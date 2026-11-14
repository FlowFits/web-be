#!/usr/bin/env python3
"""
Normalisasi dataset workout (megaGymDataset.csv) menjadi SATU tabel `exercises`
yang mengikuti kebutuhan workout plan FlowFits.

Input:
  data/workouts/raw/megaGymDataset.csv
      2.918 baris latihan dari Kaggle MegaGym Dataset.

Output (default: data/workouts/):
  exercises_master.csv    tabel lean (siap import DB / workout plan)
  exercises_master.json   array JSON
  exercises_master.jsonl  satu objek JSON per baris
  exercises_master.sql    REPLACE INTO ... untuk MariaDB/MySQL
  exercises_ai.json       array objek AI
  exercises_ai.jsonl      satu objek AI per baris (untuk RAG/LLM)
  exercises_ai.txt        satu kalimat per latihan
  dedup_log.csv           audit duplikat yang digabung
  normalization_report.md

Cara pakai (dari folder web-be):
  python scripts/normalize_exercises.py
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


def clean_text(value: object) -> str:
    """NFC, rapikan spasi, buang spasi di ujung."""
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return ""
    text = unicodedata.normalize("NFC", str(value))
    text = text.replace("\u00a0", " ").replace("\u200b", "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def clean_title(value: object) -> str:
    """Bersihkan judul, termasuk tanda hubung di akhir yang tidak perlu."""
    text = clean_text(value)
    text = re.sub(r"[\s\-–—]+$", "", text)
    return text.strip()


def name_key(value: object) -> str:
    """Kunci dedupe/pencarian: ASCII, lowercase, tanpa tanda baca."""
    text = unicodedata.normalize("NFKD", clean_text(value))
    text = text.encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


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


def df_to_python_records(df: pd.DataFrame) -> list[dict]:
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


def build_exercises(path: Path) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    # keep_default_na=False supaya nilai "None" pada Equipment tidak berubah jadi NaN.
    raw = pd.read_csv(path, encoding="utf-8-sig", keep_default_na=False, na_values=[])

    df = pd.DataFrame({
        "exercise_name": raw["Title"].map(clean_title),
        "exercise_name_key": raw["Title"].map(name_key),
        "body_part": raw["BodyPart"].map(clean_text),
        "equipment": raw["Equipment"].map(clean_text).replace({
            "Body Only": "Bodyweight",
            "None": "Bodyweight",
        }),
        "level": raw["Level"].map(clean_text),
        "exercise_type": raw["Type"].map(clean_text),
        "description": raw["Desc"].map(clean_text),
        "rating": pd.to_numeric(raw["Rating"], errors="coerce"),
        "_row": np.arange(1, len(raw) + 1),
        "_original_title": raw["Title"],
    })
    df["description"] = df["description"].where(df["description"].str.len() > 0, None)

    df["_has_desc"] = df["description"].notna().astype(int)
    df["_has_rating"] = df["rating"].notna().astype(int)
    df["_desc_len"] = df["description"].fillna("").str.len()

    # Dedupe: judul sama (case/whitespace/tanda baca-insensitive).
    # Pilih baris dengan deskripsi + rating terlengkap.
    ordered = df.sort_values(
        ["exercise_name_key", "_has_desc", "_has_rating", "_desc_len", "_row"],
        ascending=[True, False, False, False, True],
    )
    dup_mask = ordered.duplicated("exercise_name_key", keep="first")
    kept = ordered[~dup_mask].copy()
    dropped = ordered[dup_mask].copy()

    log_rows = []
    for key, group in ordered.groupby("exercise_name_key", sort=False):
        if len(group) < 2:
            continue
        winner = group.iloc[0]
        for _, loser in group.iloc[1:].iterrows():
            log_rows.append({
                "exercise_name_key": key,
                "kept_name": winner["exercise_name"],
                "kept_source_row": int(winner["_row"]),
                "dropped_name": loser["exercise_name"],
                "dropped_source_row": int(loser["_row"]),
                "reason": "duplicate_title_keep_most_complete",
            })
    dedup_log = pd.DataFrame(log_rows)

    kept["title_cleaned"] = (
        kept["_original_title"].map(clean_text) != kept["exercise_name"]
    ).astype(int)
    kept["has_description"] = kept["_has_desc"]
    kept["has_rating"] = kept["_has_rating"]
    kept["rating_zero"] = (kept["rating"].fillna(-1) == 0).astype(int)

    stats = {
        "raw_rows": len(raw),
        "unique_names": int(df["exercise_name_key"].nunique()),
        "dup_groups": int((df.groupby("exercise_name_key").size() > 1).sum()),
        "dup_rows": int(len(dropped)),
        "titles_cleaned": int(kept["title_cleaned"].sum()),
        "missing_desc": int((kept["has_description"] == 0).sum()),
        "missing_rating": int((kept["has_rating"] == 0).sum()),
        "rating_zero": int(kept["rating_zero"].sum()),
        "types": kept["exercise_type"].value_counts().to_dict(),
        "body_parts": kept["body_part"].value_counts().to_dict(),
        "equipment": kept["equipment"].value_counts().to_dict(),
        "levels": kept["level"].value_counts().to_dict(),
    }
    return kept, dedup_log, stats


def finalize(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values("exercise_name_key", kind="stable").reset_index(drop=True)
    df["exercise_id"] = [f"EX-{i:04d}" for i in range(1, len(df) + 1)]

    columns = [
        "exercise_id", "exercise_name", "body_part", "equipment",
        "level", "exercise_type", "description",
    ]
    return df[columns].copy()


def build_ai_records(df: pd.DataFrame) -> list[dict]:
    records = []
    for row in df_to_python_records(df):
        description = row["description"]
        text = (
            f"{row['exercise_name']} "
            f"({row['exercise_type']}, {row['body_part']}, "
            f"{row['equipment']}, {row['level']})."
        )
        if description:
            text += f" {description}"
        records.append({
            "id": row["exercise_id"],
            "name": row["exercise_name"],
            "body_part": row["body_part"],
            "equipment": row["equipment"],
            "level": row["level"],
            "type": row["exercise_type"],
            "description": description,
            "text": text,
        })
    return records


def write_outputs(
    df: pd.DataFrame,
    dedup_log: pd.DataFrame,
    out_dir: Path,
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)

    df.to_csv(out_dir / "exercises_master.csv", index=False, encoding="utf-8-sig")

    records = df_to_python_records(df)
    with open(out_dir / "exercises_master.json", "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=2)
    with open(out_dir / "exercises_master.jsonl", "w", encoding="utf-8") as f:
        for row in records:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    ai_records = build_ai_records(df)
    with open(out_dir / "exercises_ai.json", "w", encoding="utf-8") as f:
        json.dump(ai_records, f, ensure_ascii=False, indent=2)
    with open(out_dir / "exercises_ai.jsonl", "w", encoding="utf-8") as f:
        for row in ai_records:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    with open(out_dir / "exercises_ai.txt", "w", encoding="utf-8") as f:
        for row in ai_records:
            f.write(row["text"] + "\n")

    dedup_log.to_csv(out_dir / "dedup_log.csv", index=False, encoding="utf-8-sig")

    cols = list(df.columns)
    values = []
    for _, row in df.iterrows():
        values.append("(" + ", ".join(sql_literal(row[c]) for c in cols) + ")")
    sql = [
        "-- Auto-generated oleh scripts/normalize_exercises.py",
        "-- Jalankan migration 2026-11-14_exercises_master.sql terlebih dahulu.",
        "SET NAMES utf8mb4;",
        "USE fitness_app;",
        "",
        f"REPLACE INTO exercises ({', '.join(cols)}) VALUES",
        ",\n".join(values) + ";",
        "",
    ]
    (out_dir / "exercises_master.sql").write_text("\n".join(sql), encoding="utf-8")


def report(df: pd.DataFrame, dedup_log: pd.DataFrame, stats: dict) -> str:
    lines = [
        "# Laporan Normalisasi `exercises`",
        "",
        f"Tabel aplikasi (lean): **{len(df):,} baris x {len(df.columns)} kolom**.",
        f"- Duplikat judul yang digabung: **{len(dedup_log):,} baris**",
        f"- Deskripsi kosong: **{stats['missing_desc']:,}** (tetap disimpan, `NULL`)",
        f"- Rating kosong: **{stats['missing_rating']:,}** (rating tidak masuk tabel)",
        "",
        "Kolom yang dipakai:",
        "`exercise_id, exercise_name, body_part, equipment, level, exercise_type, description`.",
        "",
        "## Sumber data",
        "",
        f"- Baris mentah: **{stats['raw_rows']:,}**",
        f"- Nama unik setelah dedupe: **{stats['unique_names']:,}**",
        f"- Grup duplikat: **{stats['dup_groups']}**",
        f"- Judul dirapikan (spasi/tanda hubung): **{stats['titles_cleaned']}**",
        "",
        "## Distribusi",
        "",
        "### Tipe latihan",
        "",
    ]
    for key, count in stats["types"].items():
        lines.append(f"- `{key}`: {count:,}")
    lines += ["", "### Body part", ""]
    for key, count in stats["body_parts"].items():
        lines.append(f"- `{key}`: {count:,}")
    lines += ["", "### Equipment", ""]
    for key, count in stats["equipment"].items():
        lines.append(f"- `{key}`: {count:,}")
    lines += ["", "### Level", ""]
    for key, count in stats["levels"].items():
        lines.append(f"- `{key}`: {count:,}")
    lines += [
        "",
        "## Keputusan normalisasi",
        "",
        "1. **Satu tabel** `exercises` untuk katalog latihan.",
        "2. **Hanya kolom yang dibutuhkan workout plan**: nama, body part, equipment,",
        "   level, tipe, deskripsi. Rating, RatingDesc, dan kolom index dibuang.",
        "3. **Dedupe judul** case/whitespace/tanda baca-insensitive; baris dengan",
        "   deskripsi + rating terlengkap dipertahankan. Audit di `dedup_log.csv`.",
        "4. **Equipment `Body Only` dan `None` digabung menjadi `Bodyweight`.**",
        "5. **Tidak ada sets/reps default** karena dataset tidak menyediakannya;",
        "   sets/reps diisi trainer/AI saat menyusun workout plan.",
        "",
        "## Catatan",
        "",
        "- Deskripsi kosong tetap `NULL`; AI memakai metadata sebagai ringkasan.",
        "- `exercises_ai.jsonl` berisi objek + kalimat siap pakai untuk AI/RAG.",
        "- Untuk workout plan, pilih `exercise_id`, lalu isi sets/reps/weight di",
        "  `workout_items`.",
    ]
    return "\n".join(lines) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    base = Path(__file__).resolve().parent.parent
    parser.add_argument("--input", type=Path, default=base / "data/workouts/raw/megaGymDataset.csv")
    parser.add_argument("--out", type=Path, default=base / "data/workouts")
    args = parser.parse_args()

    kept, dedup_log, stats = build_exercises(args.input)
    final = finalize(kept)

    assert final["exercise_id"].is_unique, "exercise_id tidak unik"
    assert not final["exercise_name"].str.lower().duplicated().any(), "nama latihan duplikat"
    assert final[["exercise_name", "body_part", "equipment", "level", "exercise_type"]].notna().all().all()

    write_outputs(final, dedup_log, args.out)
    (args.out / "normalization_report.md").write_text(
        report(final, dedup_log, stats), encoding="utf-8"
    )

    print(f"OK: {len(final):,} baris x {len(final.columns)} kolom -> {args.out}")
    print(f"Duplikat digabung: {len(dedup_log):,}")
    print(f"Deskripsi kosong: {stats['missing_desc']:,}")


if __name__ == "__main__":
    main()
