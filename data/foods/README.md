# Foods — Satu Tabel, Semua per 100 g

Folder ini berisi hasil normalisasi **dua dataset** menjadi **satu tabel `foods`**
yang mengikuti kebutuhan meal plan FlowFits.

| Sumber | Isi asli | Setelah normalisasi |
|---|---|---|
| `raw/nutrition.csv` | 1.346 makanan Indonesia | 1.282 baris |
| `raw/food_menu_nutrition_dataset.csv` | 7.500 observasi menu internasional | 111 item |
| **Total** | 8.846 baris | **1.393 baris** |

63 baris dibuang karena nilai mustahil secara fisik atau kalori tidak cocok
dengan makro. Auditnya ada di `foods_rejected.csv`.

## Prinsip utama: semua per 100 g

Ini yang bikin data aman dipakai AI maupun aplikasi:

- Indonesia **sudah** per 100 g.
- Menu internasional aslinya per serving (50–760 g). Nilainya dikonversi dulu
  ke per 100 g **sebelum** diagregasi.
- Tidak ada lagi `serving_size_g` yang berbeda-beda.
- Porsi dihitung seragam:

```
nilai_porsi = nilai_per_100g × gram_porsi / 100
```

Contoh: 150 g nasi = `kalori_per_100g × 1,5`.

## Kolom (7 kolom)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `food_id` | string | `IDN-0001` / `MNU-0001` |
| `food_name` | string | Nama makanan |
| `menu_type` | enum | `INDONESIA` / `INTERNATIONAL` |
| `calories_per_100g` | decimal | kkal per 100 g |
| `protein_g_per_100g` | decimal | gram protein per 100 g |
| `fat_g_per_100g` | decimal | gram lemak per 100 g |
| `carbs_g_per_100g` | decimal | gram karbohidrat per 100 g |

Kolom yang **tidak** dipakai dan dihapus: porsi per serving, harga, rating,
brand, negara, kota, gula, sodium, gambar, kategori, diet type, flag kualitas.

## File

| File | Isi |
|---|---|
| `foods_master.csv` | Tabel utama, 1.393 baris × 7 kolom (UTF-8 BOM, aman Excel). |
| `foods_master.json` | Array JSON. |
| `foods_master.jsonl` | Satu objek JSON per baris. |
| `foods_master.sql` | `REPLACE INTO foods ...` siap import MariaDB/MySQL. |
| `foods_ai.json` | Array objek AI: `{id, name, type, basis, per_100g, text}`. |
| `foods_ai.jsonl` | Satu objek AI per baris — **pakai ini untuk RAG/LLM**. |
| `foods_ai.txt` | Satu kalimat per makanan - paling gampang ditempel ke prompt. |
| `ai_prompt.md` | System prompt + contoh output JSON untuk AI meal planner. |
| `foods_rejected.csv` | 63 baris yang dibuang + alasan. |
| `dedup_log.csv` | Audit 4 duplikat nama Indonesia. |
| `data_dictionary.md` | Arti kolom + contoh query. |
| `normalization_report.md` | Ringkasan proses dan temuan kualitas. |
| `raw/` | Data mentah (jangan diedit). |

Skema DB: [`../../migrations/2026-11-12_foods_master.sql`](../../migrations/2026-11-12_foods_master.sql).
Script regenerasi: [`../../scripts/normalize_foods.py`](../../scripts/normalize_foods.py).

## Format untuk AI

`foods_ai.jsonl` sengaja dibuat self-contained per makanan:

```json
{
  "id": "IDN-0001",
  "name": "Abon",
  "type": "Indonesia",
  "basis": "per_100g",
  "per_100g": {
    "calories_kcal": 280.0,
    "protein_g": 9.2,
    "fat_g": 28.4,
    "carbs_g": 0.0
  },
  "text": "Abon (Indonesia) per 100 g: 280 kkal, 9.2 g protein, 28.4 g lemak, 0 g karbohidrat."
}
```

Kenapa format ini aman untuk AI:

1. **Basis eksplisit** — `basis: "per_100g"` dan nama kolom `*_per_100g`.
2. **Tidak ada porsi variatif** — AI tidak perlu menebak 100 g atau 250 g.
3. **Ada `text`** — bisa langsung di-embed untuk RAG atau dimasukkan ke prompt.
4. **`per_100g` nested** — AI tidak salah baca urutan kolom.

Kalau mau paling sederhana, `foods_ai.txt` berisi satu kalimat per makanan
(tanpa JSON) dan bisa langsung ditempel ke prompt.

Contoh system prompt:

```
Kamu adalah ahli gizi. Semua nilai gizi pada data makanan adalah PER 100 GRAM.
Untuk porsi X gram, hitung: nilai_per_100g * X / 100.
Jangan mengarang makanan atau nilai gizi di luar data yang diberikan.
```

## Regenerate

Dari folder `web-be`:

```bash
pip install pandas
python scripts/normalize_foods.py
```

## Import ke database

```bash
mysql -u root -p fitness_app < migrations/2026-11-12_foods_master.sql
mysql -u root -p fitness_app < data/foods/foods_master.sql
```

Atau via phpMyAdmin:

1. Import `migrations/2026-11-12_foods_master.sql`.
2. Import `data/foods/foods_master.csv` ke tabel `foods`
   (format CSV, UTF-8, centang "first line contains column names").

> `seed.js` tidak men-drop `foods` karena tidak ada di array `DROP TABLE`.
> Tetapi `seed.js` juga belum membuat tabel ini. Jalankan migration setelah
> setup database baru / setelah `npm run seed`.

## Hubungan ke `meal_items`

Tabel `meal_items` saat ini:

```sql
id, meal_plan_id, meal_category, food_name, portion_description, calories
```

Karena `foods` sekarang per 100 g, hitung dulu porsi saat membuat meal item:

```
kalori_porsi   = calories_per_100g * gram_porsi / 100
protein_porsi  = protein_g_per_100g * gram_porsi / 100
fat_porsi      = fat_g_per_100g * gram_porsi / 100
karbo_porsi    = carbs_g_per_100g * gram_porsi / 100
```

Contoh:

```sql
-- Misal porsi 150 g
SELECT food_name,
       ROUND(calories_per_100g * 150 / 100, 1) AS calories,
       ROUND(protein_g_per_100g * 150 / 100, 1) AS protein_g,
       ROUND(fat_g_per_100g * 150 / 100, 1) AS fat_g,
       ROUND(carbs_g_per_100g * 150 / 100, 1) AS carbs_g
FROM foods
WHERE food_id = 'IDN-0001';
```

Untuk memperbaiki gap "makro meal", tambahkan kolom makro di `meal_items`:

```sql
ALTER TABLE meal_items
  ADD COLUMN protein_g DECIMAL(6,2) DEFAULT 0 AFTER calories,
  ADD COLUMN fat_g DECIMAL(6,2) DEFAULT 0 AFTER protein_g,
  ADD COLUMN carbs_g DECIMAL(6,2) DEFAULT 0 AFTER fat_g;
```

## Catatan

- `food_id` bisa memiliki nomor tidak berurutan karena baris yang dibuang tetap
  tercatat di `foods_rejected.csv`.
- Menu internasional adalah agregat median lintas brand/kota; bukan harga/rating
  per lokasi.
- Kalori dan makro di tabel ini sudah konsisten, jadi aman untuk meal plan.
- Cek lisensi kedua dataset sebelum dipakai produksi/komersial.

## Langkah berikutnya (opsional)

- Tambah `food_id` di `meal_items` sebagai FK ke `foods`.
- Tambah kolom makro di `meal_items` + API `/today` + model Flutter.
- Tambah serat (`fiber_g`) jika ada sumber lain.
