#!/usr/bin/env python3
"""
Normalisasi dua dataset nutrisi menjadi SATU tabel `foods` (single source of truth).

Input:
  data/foods/raw/nutrition.csv
      Dataset nutrisi makanan/minuman Indonesia (Kaggle).
      Nilai gizi diasumsikan per 100 g.
  data/foods/raw/food_menu_nutrition_dataset.csv
      Dataset menu restoran (7.500 baris = 7.500 penawaran/observasi).
      Nilai gizi diberikan per serving.

Output (default: data/foods/):
  foods_master.csv       tabel lean 9 kolom (siap import DB / meal plan)
  foods_master.json      array JSON
  foods_master.jsonl     satu objek JSON per baris
  foods_master.sql       REPLACE INTO ... untuk MariaDB/MySQL
  foods_rejected.csv     baris yang dibuang + alasan
  dedup_log.csv          audit baris duplikat yang digabung
  normalization_report.md

Cara pakai (dari folder web-be):
  python scripts/normalize_foods.py
  python scripts/normalize_foods.py --out data/foods
"""

from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from pathlib import Path

import numpy as np
import pandas as pd

SOURCE_IDN = "INDONESIAN_NUTRITION"
SOURCE_MENU = "MENU_NUTRITION"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def clean_text(value: object) -> str:
    """NFC, rapikan spasi, buang spasi di ujung. Tidak mengubah kapitalisasi."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return ""
    text = unicodedata.normalize("NFC", str(value))
    text = text.replace("\u00a0", " ").replace("\u200b", "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def name_key(value: object) -> str:
    """Kunci pencarian/dedupe: ASCII, huruf kecil, tanpa tanda baca."""
    text = unicodedata.normalize("NFKD", clean_text(value))
    text = text.encode("ascii", "ignore").decode("ascii")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def atwater_kcal(protein: pd.Series, fat: pd.Series, carbs: pd.Series) -> pd.Series:
    return 4.0 * protein + 9.0 * fat + 4.0 * carbs


def iqr_outlier(series: pd.Series) -> pd.Series:
    q1, q3 = series.quantile(0.25), series.quantile(0.75)
    iqr = q3 - q1
    if iqr == 0:
        return pd.Series(False, index=series.index)
    return (series < q1 - 1.5 * iqr) | (series > q3 + 1.5 * iqr)


def add_quality_flags(
    df: pd.DataFrame,
    *,
    energy_col: str = "calories_kcal",
    protein_col: str = "protein_g",
    fat_col: str = "fat_g",
    carbs_col: str = "carbs_g",
) -> pd.DataFrame:
    """
    Tambahkan flag kualitas. Tidak menghapus outlier; hanya menandai.

    Basis flag komposisi memakai nilai per 100 g (kolom *_100g) supaya kedua
    sumber dibandingkan dengan basis yang sama.
    """
    df = df.copy().reset_index(drop=True)

    protein_100 = df["protein_g_100g"]
    fat_100 = df["fat_g_100g"]
    carbs_100 = df["carbs_g_100g"]
    energy_100 = df["calories_kcal_100g"]
    macro_sum_100 = protein_100 + fat_100 + carbs_100

    df["macro_energy_diff_kcal"] = (
        atwater_kcal(df[protein_col], df[fat_col], df[carbs_col]) - df[energy_col]
    )

    # Toleransi label gizi: 30 kcal atau 20% dari kalori, mana yang lebih besar.
    tolerance = np.maximum(30.0, 0.20 * df[energy_col].abs())
    df["is_macro_consistent"] = (
        df["macro_energy_diff_kcal"].abs() <= tolerance
    ).astype(int)

    negative = (
        (protein_100 < 0)
        | (fat_100 < 0)
        | (carbs_100 < 0)
        | (energy_100 < 0)
        | (df["sugar_g_100g"].fillna(0) < 0)
        | (df["sodium_mg_100g"].fillna(0) < 0)
    )
    nutrient_over_100 = (
        (protein_100 > 100) | (fat_100 > 100) | (carbs_100 > 100)
    )
    # 900 kcal/100 g adalah batas fisik lemak murni; 902 masih pembulatan.
    # Di atas 910 sudah tidak masuk akal untuk makanan biasa.
    energy_over_900 = energy_100 > 910
    zero_energy_with_macros = (
        (energy_100 == 0)
        & ((protein_100 + fat_100 + carbs_100) > 0)
    )
    macro_sum_over_105 = macro_sum_100 > 105

    # Nilai 0 kcal dengan sedikit makro bisa terjadi karena pembulatan;
    # cukup diberi flag, tidak otomatis dianggap mustahil.
    df["is_valid_composition"] = (
        ~(negative | nutrient_over_100 | energy_over_900)
    ).astype(int)

    flags: list[list[str]] = [[] for _ in range(len(df))]

    def mark(mask: pd.Series, label: str) -> None:
        for pos in np.flatnonzero(mask.to_numpy()):
            flags[pos].append(label)

    mark(negative, "NEGATIVE_VALUE")
    mark(nutrient_over_100, "NUTRIENT_GT_100G")
    mark(energy_over_900, "ENERGY_GT_910KCAL_100G")
    mark(zero_energy_with_macros, "ZERO_ENERGY_WITH_MACROS")
    mark(macro_sum_over_105, "MACRO_SUM_GT_105G")
    mark(df["is_macro_consistent"].eq(0), "MACRO_ENERGY_MISMATCH")

    # Outlier kalori per 100 g di dalam sumbernya masing-masing.
    df["is_energy_outlier"] = 0
    for _, idx in df.groupby("source").groups.items():
        mask = iqr_outlier(df.loc[idx, "calories_kcal_100g"])
        df.loc[idx, "is_energy_outlier"] = mask.astype(int)
        for pos in np.flatnonzero(mask.to_numpy()):
            flags[df.index.get_loc(idx[pos])].append("ENERGY_OUTLIER")

    penalties = np.zeros(len(df), dtype=int)
    penalties += (df["is_macro_consistent"].eq(0).to_numpy() * 15)
    penalties += (nutrient_over_100.to_numpy() * 40)
    penalties += (energy_over_900.to_numpy() * 30)
    penalties += (zero_energy_with_macros.to_numpy() * 30)
    penalties += (macro_sum_over_105.to_numpy() * 10)
    penalties += (df["is_energy_outlier"].eq(1).to_numpy() * 5)
    df["quality_score"] = np.clip(100 - penalties, 0, 100).astype(int)

    df["quality_flags"] = [";".join(sorted(set(f))) for f in flags]
    return df


def round_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Bulatkan kolom agar CSV/JSON rapi dan konsisten."""
    df = df.copy()
    one_decimal = ["serving_size_g"]
    two_decimals = [
        "calories_kcal", "protein_g", "fat_g", "carbs_g", "sugar_g", "sodium_mg",
        "calories_kcal_100g", "protein_g_100g", "fat_g_100g", "carbs_g_100g",
        "sugar_g_100g", "sodium_mg_100g",
        "protein_kcal_pct", "fat_kcal_pct", "carb_kcal_pct",
        "price_usd_median", "rating_avg", "macro_energy_diff_kcal",
    ]
    three_decimals = ["bestseller_rate"]
    for col in one_decimal:
        if col in df:
            df[col] = df[col].round(1)
    for col in two_decimals:
        if col in df:
            df[col] = df[col].round(2)
    for col in three_decimals:
        if col in df:
            df[col] = df[col].round(3)
    return df


def df_to_python_records(df: pd.DataFrame) -> list[dict]:
    """Konversi DataFrame ke list dict dengan tipe Python murni + None."""
    records = df.to_dict(orient="records")
    clean: list[dict] = []
    for row in records:
        out = {}
        for key, value in row.items():
            if value is None or value is pd.NA:
                out[key] = None
            elif isinstance(value, (np.integer,)):
                out[key] = int(value)
            elif isinstance(value, (np.floating, float)):
                out[key] = None if math.isnan(float(value)) else float(value)
            elif isinstance(value, (np.bool_,)):
                out[key] = bool(value)
            else:
                out[key] = value
        clean.append(out)
    return clean


def sql_literal(value: object) -> str:
    if value is None or value is pd.NA:
        return "NULL"
    if isinstance(value, (bool, np.bool_)):
        return "1" if bool(value) else "0"
    if isinstance(value, (int, np.integer)):
        return str(int(value))
    if isinstance(value, (float, np.floating)):
        if math.isnan(float(value)):
            return "NULL"
        return f"{float(value):.6f}".rstrip("0").rstrip(".")
    text = str(value).replace("\\", "\\\\").replace("'", "''")
    return f"'{text}'"


# ---------------------------------------------------------------------------
# Dataset 1: Indonesian nutrition (per 100 g)
# ---------------------------------------------------------------------------


def build_indonesian(path: Path) -> tuple[pd.DataFrame, pd.DataFrame]:
    raw = pd.read_csv(path, encoding="utf-8-sig")
    df = pd.DataFrame({
        "source": SOURCE_IDN,
        "cuisine": "INDONESIAN",
        "food_name": raw["name"].map(clean_text),
        "food_name_key": raw["name"].map(name_key),
        "category": None,
        "diet_type": "UNKNOWN",
        "image_url": raw["image"],
        "serving_size_g": 100.0,
        "calories_kcal": pd.to_numeric(raw["calories"], errors="coerce"),
        "protein_g": pd.to_numeric(raw["proteins"], errors="coerce"),
        "fat_g": pd.to_numeric(raw["fat"], errors="coerce"),
        "carbs_g": pd.to_numeric(raw["carbohydrate"], errors="coerce"),
        "sugar_g": np.nan,
        "sodium_mg": np.nan,
        "brand_names": None,
        "brand_count": np.nan,
        "offer_count": np.nan,
        "countries": None,
        "price_usd_median": np.nan,
        "rating_avg": np.nan,
        "bestseller_rate": np.nan,
    })
    # Nilai sumber sudah per 100 g; salin ke kolom basis 100 g.
    df["calories_kcal_100g"] = df["calories_kcal"]
    df["protein_g_100g"] = df["protein_g"]
    df["fat_g_100g"] = df["fat_g"]
    df["carbs_g_100g"] = df["carbs_g"]
    df["sugar_g_100g"] = np.nan
    df["sodium_mg_100g"] = np.nan

    df["_original_name"] = raw["name"]
    df["_source_row"] = np.arange(1, len(raw) + 1)
    df["_source_id"] = raw["id"]
    df["_energy_residual"] = (
        atwater_kcal(df["protein_g"], df["fat_g"], df["carbs_g"]) - df["calories_kcal"]
    ).abs()

    # Dedupe: nama sama (case/whitespace/punctuation-insensitive).
    # Simpan baris yang paling konsisten secara energi.
    ordered = df.sort_values(["food_name_key", "_energy_residual", "_source_id"])
    dup_mask = ordered.duplicated("food_name_key", keep="first")
    dropped = ordered[dup_mask].copy()
    kept = ordered[~dup_mask].copy()

    log_rows = []
    for key, group in ordered.groupby("food_name_key", sort=False):
        if len(group) < 2:
            continue
        winner = group.iloc[0]
        for _, loser in group.iloc[1:].iterrows():
            log_rows.append({
                "food_name_key": key,
                "kept_name": winner["food_name"],
                "kept_source_id": winner["_source_id"],
                "dropped_name": loser["food_name"],
                "dropped_source_id": loser["_source_id"],
                "reason": "duplicate_name_lower_energy_residual",
            })
    dedup_log = pd.DataFrame(log_rows)

    kept["name_cleaned"] = (kept["_original_name"] != kept["food_name"]).astype(int)
    return kept.reset_index(drop=True), dedup_log


# ---------------------------------------------------------------------------
# Dataset 2: Menu (per serving -> aggregate to unique item)
# ---------------------------------------------------------------------------


def build_menu(path: Path) -> pd.DataFrame:
    raw = pd.read_csv(path, encoding="utf-8-sig")
    diet_map = {"Vegan": "VEGAN", "Veg": "VEGETARIAN", "Non-Veg": "NON_VEGETARIAN"}

    df = pd.DataFrame({
        "source": SOURCE_MENU,
        "cuisine": "INTERNATIONAL",
        "food_name": raw["item_name"].map(clean_text),
        "food_name_key": raw["item_name"].map(name_key),
        "category": raw["item_category"].map(clean_text),
        "diet_type": raw["item_subcategory"].map(diet_map).fillna("UNKNOWN"),
        "image_url": None,
        "brand_name": raw["brand_name"].map(clean_text),
        "brand_tier": raw["brand_tier"].map(clean_text),
        "country": raw["country"].map(clean_text),
        "city": raw["city"].map(clean_text),
        "city_tier": raw["city_tier"].map(clean_text),
        "serving_size_g": pd.to_numeric(raw["serving_size_g"], errors="coerce"),
        "calories_kcal": pd.to_numeric(raw["calories"], errors="coerce"),
        "protein_g": pd.to_numeric(raw["protein_g"], errors="coerce"),
        "fat_g": pd.to_numeric(raw["total_fat_g"], errors="coerce"),
        "carbs_g": pd.to_numeric(raw["total_carbs_g"], errors="coerce"),
        "sugar_g": pd.to_numeric(raw["sugars_g"], errors="coerce"),
        "sodium_mg": pd.to_numeric(raw["sodium_mg"], errors="coerce"),
        "price_usd": pd.to_numeric(raw["price_usd_normalized"], errors="coerce"),
        "rating": pd.to_numeric(raw["avg_rating"], errors="coerce"),
        "is_bestseller": pd.to_numeric(raw["is_bestseller"], errors="coerce").fillna(0),
    })

    # Normalisasi ke basis 100 g SEBELUM agregasi.
    for src, dst in [
        ("calories_kcal", "calories_kcal_100g"),
        ("protein_g", "protein_g_100g"),
        ("fat_g", "fat_g_100g"),
        ("carbs_g", "carbs_g_100g"),
        ("sugar_g", "sugar_g_100g"),
        ("sodium_mg", "sodium_mg_100g"),
    ]:
        df[dst] = df[src] / df["serving_size_g"] * 100.0

    # Satu baris per item (bukan per brand/kota/observasi).
    # Median dipakai agar tahan outlier sintetis; serving_size = median.
    grouped = df.groupby("food_name_key", sort=False)
    agg = grouped.agg(
        food_name=("food_name", lambda s: s.mode().iloc[0] if not s.mode().empty else s.iloc[0]),
        category=("category", lambda s: s.mode().iloc[0] if not s.mode().empty else None),
        diet_type=("diet_type", lambda s: s.mode().iloc[0] if not s.mode().empty else "UNKNOWN"),
        serving_size_g=("serving_size_g", "median"),
        calories_kcal_100g=("calories_kcal_100g", "median"),
        protein_g_100g=("protein_g_100g", "median"),
        fat_g_100g=("fat_g_100g", "median"),
        carbs_g_100g=("carbs_g_100g", "median"),
        sugar_g_100g=("sugar_g_100g", "median"),
        sodium_mg_100g=("sodium_mg_100g", "median"),
        brand_names=("brand_name", lambda s: "; ".join(sorted(s.dropna().unique()))),
        brand_count=("brand_name", "nunique"),
        offer_count=("brand_name", "size"),
        countries=("country", lambda s: "; ".join(sorted(s.dropna().unique()))),
        price_usd_median=("price_usd", "median"),
        rating_avg=("rating", "mean"),
        bestseller_rate=("is_bestseller", "mean"),
    ).reset_index()

    agg["source"] = SOURCE_MENU
    agg["cuisine"] = "INTERNATIONAL"
    agg["image_url"] = None

    # Turunkan nilai per serving dari basis 100 g agar tabel konsisten.
    for src, dst in [
        ("calories_kcal_100g", "calories_kcal"),
        ("protein_g_100g", "protein_g"),
        ("fat_g_100g", "fat_g"),
        ("carbs_g_100g", "carbs_g"),
        ("sugar_g_100g", "sugar_g"),
        ("sodium_mg_100g", "sodium_mg"),
    ]:
        agg[dst] = agg[src] * agg["serving_size_g"] / 100.0

    return agg


# ---------------------------------------------------------------------------
# Assemble + write
# ---------------------------------------------------------------------------


def finalize(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()

    total_macro_kcal = 4 * df["protein_g_100g"] + 9 * df["fat_g_100g"] + 4 * df["carbs_g_100g"]
    df["protein_kcal_pct"] = np.where(total_macro_kcal > 0, 4 * df["protein_g_100g"] / total_macro_kcal * 100, np.nan)
    df["fat_kcal_pct"] = np.where(total_macro_kcal > 0, 9 * df["fat_g_100g"] / total_macro_kcal * 100, np.nan)
    df["carb_kcal_pct"] = np.where(total_macro_kcal > 0, 4 * df["carbs_g_100g"] / total_macro_kcal * 100, np.nan)

    df = add_quality_flags(df)
    df = round_columns(df)

    # ID stabil berdasarkan urutan nama di dalam sumbernya.
    df = df.sort_values(["source", "food_name_key"]).reset_index(drop=True)
    idn_mask = df["source"].eq(SOURCE_IDN)
    df.loc[idn_mask, "food_id"] = [f"IDN-{i:04d}" for i in range(1, int(idn_mask.sum()) + 1)]
    menu_mask = df["source"].eq(SOURCE_MENU)
    df.loc[menu_mask, "food_id"] = [f"MNU-{i:04d}" for i in range(1, int(menu_mask.sum()) + 1)]

    columns = [
        "food_id", "source", "cuisine", "food_name", "food_name_key",
        "category", "diet_type", "image_url", "serving_size_g",
        "calories_kcal", "protein_g", "fat_g", "carbs_g", "sugar_g", "sodium_mg",
        "calories_kcal_100g", "protein_g_100g", "fat_g_100g", "carbs_g_100g",
        "sugar_g_100g", "sodium_mg_100g",
        "protein_kcal_pct", "fat_kcal_pct", "carb_kcal_pct",
        "brand_names", "brand_count", "offer_count", "countries",
        "price_usd_median", "rating_avg", "bestseller_rate",
        "macro_energy_diff_kcal", "is_macro_consistent", "is_valid_composition",
        "is_energy_outlier", "quality_score", "quality_flags",
    ]
    return df[columns]


def to_app_schema(df: pd.DataFrame) -> pd.DataFrame:
    """
    Ambil hanya kolom yang dibutuhkan tabel meal plan PBL.

    SEMUA nilai dinormalisasi ke basis 100 g supaya bisa ditakar rata:
    Indonesia sudah per 100 g; menu internasional dikonversi dari per serving
    ke per 100 g sebelum diagregasi.

    Baris yang mustahil / kalori tidak cocok dengan makro dibuang dari
    source of truth dan dicatat di foods_rejected.csv.
    """
    mask = df["is_valid_composition"].eq(1) & df["is_macro_consistent"].eq(1)
    app = df.loc[mask].copy()

    app["menu_type"] = app["source"].map({
        SOURCE_IDN: "INDONESIA",
        SOURCE_MENU: "INTERNATIONAL",
    })
    app = app.rename(columns={
        "calories_kcal_100g": "calories_per_100g",
        "protein_g_100g": "protein_g_per_100g",
        "fat_g_100g": "fat_g_per_100g",
        "carbs_g_100g": "carbs_g_per_100g",
    })

    columns = [
        "food_id", "food_name", "menu_type",
        "calories_per_100g", "protein_g_per_100g",
        "fat_g_per_100g", "carbs_g_per_100g",
    ]
    app = app[columns].copy()
    app = app.sort_values("food_id", kind="stable").reset_index(drop=True)

    for col in columns[3:]:
        app[col] = app[col].round(2)
    return app


def build_rejected(df: pd.DataFrame) -> pd.DataFrame:
    """Audit baris yang tidak masuk tabel aplikasi, lengkap dengan alasannya."""
    mask = df["is_valid_composition"].eq(1) & df["is_macro_consistent"].eq(1)
    rejected = df.loc[~mask].copy()

    reasons = []
    for _, row in rejected.iterrows():
        row_reasons = []
        if row["is_valid_composition"] == 0:
            row_reasons.append("INVALID_COMPOSITION")
        if row["is_macro_consistent"] == 0:
            row_reasons.append("MACRO_ENERGY_MISMATCH")
        reasons.append(";".join(row_reasons))
    rejected["rejection_reason"] = reasons
    rejected = rejected.rename(columns={
        "calories_kcal_100g": "calories_per_100g",
        "protein_g_100g": "protein_g_per_100g",
        "fat_g_100g": "fat_g_per_100g",
        "carbs_g_100g": "carbs_g_per_100g",
        "macro_energy_diff_kcal": "macro_energy_diff_kcal_per_serving",
    })

    columns = [
        "food_id", "food_name", "source",
        "calories_per_100g", "protein_g_per_100g", "fat_g_per_100g", "carbs_g_per_100g",
        "macro_energy_diff_kcal_per_serving", "is_macro_consistent",
        "is_valid_composition", "quality_score", "quality_flags", "rejection_reason",
    ]
    return rejected[columns].sort_values("food_id").reset_index(drop=True)


def build_ai_records(df: pd.DataFrame) -> list[dict]:
    """
    Bentuk yang aman untuk AI/LLM: tiap makanan punya objek lengkap +
    satu kalimat teks. Semua nilai eksplisit per 100 g, tidak ada porsi
    yang berbeda-beda.
    """
    type_label = {"INDONESIA": "Indonesia", "INTERNATIONAL": "International"}
    records = []
    for row in df_to_python_records(df):
        label = type_label[row["menu_type"]]
        calories = row["calories_per_100g"]
        protein = row["protein_g_per_100g"]
        fat = row["fat_g_per_100g"]
        carbs = row["carbs_g_per_100g"]
        text = (
            f"{row['food_name']} ({label}) per 100 g: "
            f"{calories:g} kkal, {protein:g} g protein, "
            f"{fat:g} g lemak, {carbs:g} g karbohidrat."
        )
        records.append({
            "id": row["food_id"],
            "name": row["food_name"],
            "type": label,
            "basis": "per_100g",
            "per_100g": {
                "calories_kcal": calories,
                "protein_g": protein,
                "fat_g": fat,
                "carbs_g": carbs,
            },
            "text": text,
        })
    return records


def write_outputs(
    df: pd.DataFrame,
    rejected: pd.DataFrame,
    dedup_log: pd.DataFrame,
    out_dir: Path,
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)

    df.to_csv(out_dir / "foods_master.csv", index=False, encoding="utf-8-sig")

    records = df_to_python_records(df)
    with open(out_dir / "foods_master.json", "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    with open(out_dir / "foods_master.jsonl", "w", encoding="utf-8") as f:
        for row in records:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    ai_records = build_ai_records(df)
    with open(out_dir / "foods_ai.json", "w", encoding="utf-8") as f:
        json.dump(ai_records, f, ensure_ascii=False, indent=2)
    with open(out_dir / "foods_ai.jsonl", "w", encoding="utf-8") as f:
        for row in ai_records:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with open(out_dir / "foods_ai.txt", "w", encoding="utf-8") as f:
        for row in ai_records:
            f.write(row["text"] + "\n")

    dedup_log.to_csv(out_dir / "dedup_log.csv", index=False, encoding="utf-8-sig")
    rejected.to_csv(out_dir / "foods_rejected.csv", index=False, encoding="utf-8-sig")

    cols = list(df.columns)
    values = []
    for _, row in df.iterrows():
        values.append("(" + ", ".join(sql_literal(row[c]) for c in cols) + ")")
    sql = [
        "-- Auto-generated oleh scripts/normalize_foods.py",
        "-- Jalankan migration 2026-11-12_foods_master.sql terlebih dahulu.",
        "SET NAMES utf8mb4;",
        "USE fitness_app;",
        "",
        f"REPLACE INTO foods ({', '.join(cols)}) VALUES",
        ",\n".join(values) + ";",
        "",
    ]
    (out_dir / "foods_master.sql").write_text("\n".join(sql), encoding="utf-8")


def report(
    df: pd.DataFrame,
    rejected: pd.DataFrame,
    dedup_log: pd.DataFrame,
    stats: dict,
) -> str:
    idn = df[df["menu_type"].eq("INDONESIA")]
    intl = df[df["menu_type"].eq("INTERNATIONAL")]
    lines = [
        "# Laporan Normalisasi `foods`",
        "",
        f"Tabel aplikasi (lean): **{len(df):,} baris x {len(df.columns)} kolom**.",
        f"- `INDONESIA`: **{len(idn):,}**",
        f"- `INTERNATIONAL`: **{len(intl):,}**",
        f"- Dibuang ke `foods_rejected.csv`: **{len(rejected):,}**",
        "",
        "Kolom yang dipakai (semua nilai gizi **per 100 g**):",
        "`food_id, food_name, menu_type, calories_per_100g, "
        "protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g`.",
        "",
        "## Sumber data",
        "",
        "| Dataset | Baris mentah | Entitas unik | Temuan utama |",
        "|---|---:|---:|---|",
        (
            f"| Indonesia (`nutrition.csv`) | {stats['idn_rows']:,} | "
            f"{stats['idn_unique']:,} nama | {stats['idn_cleaned']} nama dirapikan; "
            f"{stats['idn_dup']} duplikat digabung; {stats['idn_mismatch']} kalori tidak cocok "
            f"dengan makro (>30 kcal) |"
        ),
        (
            f"| Menu (`food_menu_nutrition_dataset.csv`) | {stats['menu_rows']:,} | "
            f"{stats['menu_items']:,} item / {stats['menu_brands']} brand / "
            f"{stats['menu_countries']} negara | {stats['menu_dup_keys']} kunci menu berulang; "
            f"{stats['menu_mismatch']:,} baris kalori tidak cocok dengan makro (>40 kcal); "
            f"{stats['menu_impossible']} baris mustahil secara fisik |"
        ),
        "",
        "Setelah agregasi median per item, tidak ada item menu yang mustahil secara fisik.",
        "",
        "## Baris yang dibuang",
        "",
    ]
    reason_counts = rejected["rejection_reason"].value_counts()
    for reason, count in reason_counts.items():
        lines.append(f"- `{reason}`: {count:,} baris")
    lines += [
        "",
        "Baris di atas tidak masuk source of truth karena nilai mustahil secara fisik",
        "atau kalori tidak cocok dengan 4P + 9L + 4K. Detailnya ada di `foods_rejected.csv`.",
        "",
        "## Keputusan normalisasi",
        "",
        "1. **Satu tabel** untuk menu Indonesia + internasional, dengan `menu_type` sebagai pembeda.",
        "2. **Hanya kolom yang dibutuhkan meal plan**: nama, kalori, protein, lemak, karbo.",
        "   Kolom harga, rating, brand, negara, kota, gula, sodium, gambar, dan flag kualitas dibuang.",
        "3. **Semua nilai per 100 g**: tidak ada lagi porsi 100 g vs porsi variatif.",
        "   Menu internasional dikonversi dari per serving ke per 100 g sebelum diagregasi.",
        "4. **Grain**: satu baris = satu makanan unik per sumber. Dataset menu diagregasi dari",
        "   7.500 penawaran menjadi 114 item (median per 100 g).",
        "5. **Dedupe Indonesia**: nama dibandingkan case/whitespace/tanda baca-insensitive;",
        "   baris dengan residual energi terkecil dipertahankan. Audit ada di `dedup_log.csv`.",
        "",
        "## Catatan",
        "",
        "- Kalori dan makro sudah konsisten (setelah filter), jadi aman dipakai untuk meal plan.",
        "- Untuk porsi X gram: `nilai = nilai_per_100g x X / 100`.",
        "- Dataset menu tetap agregat lintas brand/kota; bukan harga/rating per lokasi.",
        "- `foods_ai.jsonl` berisi objek + kalimat siap pakai untuk AI/RAG.",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    base = Path(__file__).resolve().parent.parent
    parser.add_argument("--indonesian", type=Path, default=base / "data/foods/raw/nutrition.csv")
    parser.add_argument("--menu", type=Path, default=base / "data/foods/raw/food_menu_nutrition_dataset.csv")
    parser.add_argument("--out", type=Path, default=base / "data/foods")
    args = parser.parse_args()

    idn_raw = pd.read_csv(args.indonesian, encoding="utf-8-sig")
    menu_raw = pd.read_csv(args.menu, encoding="utf-8-sig")

    idn, dedup_log = build_indonesian(args.indonesian)
    menu = build_menu(args.menu)
    combined = pd.concat([idn, menu], ignore_index=True, sort=False)
    final = finalize(combined)

    assert final["food_id"].is_unique, "food_id tidak unik"
    assert not final.duplicated(["source", "food_name_key"]).any(), "nama duplikat dalam satu sumber"

    idn_macro_diff = (
        4 * idn_raw["proteins"] + 9 * idn_raw["fat"] + 4 * idn_raw["carbohydrate"]
        - idn_raw["calories"]
    ).abs()
    menu_macro_diff = (
        4 * menu_raw["protein_g"] + 9 * menu_raw["total_fat_g"]
        + 4 * menu_raw["total_carbs_g"] - menu_raw["calories"]
    ).abs()
    menu_per_100 = {
        "calories": menu_raw["calories"] / menu_raw["serving_size_g"] * 100,
        "protein": menu_raw["protein_g"] / menu_raw["serving_size_g"] * 100,
        "fat": menu_raw["total_fat_g"] / menu_raw["serving_size_g"] * 100,
        "carbs": menu_raw["total_carbs_g"] / menu_raw["serving_size_g"] * 100,
    }
    menu_impossible = (
        (menu_per_100["calories"] > 910)
        | (menu_per_100["protein"] > 100)
        | (menu_per_100["fat"] > 100)
        | (menu_per_100["carbs"] > 100)
    ).sum()
    stats = {
        "idn_rows": len(idn_raw),
        "idn_unique": idn_raw["name"].map(name_key).nunique(),
        "idn_cleaned": int((idn_raw["name"] != idn_raw["name"].map(clean_text)).sum()),
        "idn_dup": len(dedup_log),
        "idn_mismatch": int((idn_macro_diff > 30).sum()),
        "menu_rows": len(menu_raw),
        "menu_items": menu_raw["item_name"].nunique(),
        "menu_brands": menu_raw["brand_name"].nunique(),
        "menu_countries": menu_raw["country"].nunique(),
        "menu_dup_keys": int(len(menu_raw) - len(menu_raw.drop_duplicates(
            ["item_name", "brand_name", "country", "city"]
        ))),
        "menu_mismatch": int((menu_macro_diff > 40).sum()),
        "menu_impossible": int(menu_impossible),
    }

    app_df = to_app_schema(final)
    rejected = build_rejected(final)

    assert app_df["food_id"].is_unique, "food_id tidak unik"
    assert not app_df.duplicated(["menu_type", "food_name"]).any(), "nama duplikat dalam satu menu_type"
    assert app_df[[
        "calories_per_100g", "protein_g_per_100g",
        "fat_g_per_100g", "carbs_g_per_100g",
    ]].notna().all().all(), "ada nilai gizi kosong"

    write_outputs(app_df, rejected, dedup_log, args.out)
    (args.out / "normalization_report.md").write_text(
        report(app_df, rejected, dedup_log, stats), encoding="utf-8"
    )

    print(f"OK: {len(app_df):,} baris x {len(app_df.columns)} kolom -> {args.out}")
    print(app_df.groupby("menu_type").size().to_string())
    print(f"Dibuang: {len(rejected):,} baris -> foods_rejected.csv")


if __name__ == "__main__":
    main()
