# Exercises — Katalog Latihan untuk Workout Plan

Folder ini berisi hasil normalisasi **megaGymDataset.csv** menjadi **satu tabel
`exercises`** yang mengikuti kebutuhan workout plan FlowFits.

| Sumber | Baris | Setelah normalisasi |
|---|---:|---:|
| `raw/megaGymDataset.csv` | 2.918 | **2.874 latihan unik** |

44 baris duplikat digabung. Tidak ada baris yang dibuang karena semua punya
nama, body part, equipment, level, dan tipe.

## Kolom (7 kolom)

| Kolom | Tipe | Keterangan |
|---|---|---|
| `exercise_id` | string | `EX-0001`, `EX-0002`, ... |
| `exercise_name` | string | Nama latihan |
| `body_part` | string | `Chest`, `Quadriceps`, `Abdominals`, ... |
| `equipment` | string | `Barbell`, `Dumbbell`, `Bodyweight`, ... |
| `level` | enum | `Beginner` / `Intermediate` / `Expert` |
| `exercise_type` | string | `Strength`, `Cardio`, `Stretching`, ... |
| `description` | text / NULL | Deskripsi/instruksi; `NULL` jika sumber kosong |

Kolom yang **tidak** dipakai dan dihapus: rating, RatingDesc, kolom index,
dan atribut lain yang tidak diperlukan workout plan.

## Kenapa tidak ada sets/reps?

Dataset hanya berisi **katalog latihan** (nama, otot, alat, level, deskripsi).
Sets, reps, dan beban adalah keputusan program latihan, bukan properti latihan.
Jadi:

- katalog menyimpan **latihan apa**;
- `workout_items` menyimpan **berapa set/reps/beban** untuk client tertentu.

Ini mencegah satu latihan dipaksa punya sets/reps yang sama untuk semua orang.

## File

| File | Isi |
|---|---|
| `exercises_master.csv` | Tabel utama, 2.874 baris × 7 kolom (UTF-8 BOM). |
| `exercises_master.json` | Array JSON. |
| `exercises_master.jsonl` | Satu objek JSON per baris. |
| `exercises_master.sql` | `REPLACE INTO exercises ...` siap import. |
| `exercises_ai.json` | Array objek AI: `{id, name, body_part, equipment, level, type, description, text}`. |
| `exercises_ai.jsonl` | Satu objek AI per baris — **pakai ini untuk RAG/LLM**. |
| `exercises_ai.txt` | Satu kalimat per latihan — paling gampang ditempel ke prompt. |
| `ai_prompt.md` | System prompt + contoh output JSON untuk AI workout planner. |
| `dedup_log.csv` | Audit 44 duplikat yang digabung. |
| `data_dictionary.md` | Arti kolom + contoh query. |
| `normalization_report.md` | Ringkasan proses dan distribusi. |
| `raw/` | Data mentah (jangan diedit). |

Skema DB: [`../../migrations/2026-11-14_exercises_master.sql`](../../migrations/2026-11-14_exercises_master.sql).
Script regenerasi: [`../../scripts/normalize_exercises.py`](../../scripts/normalize_exercises.py).

## Cara normalisasi

1. **Rapikan judul** — NFC, trim, collapse spasi, buang tanda hubung di akhir.
2. **Dedupe** — judul dibandingkan case/whitespace/tanda baca-insensitive.
   Baris dengan deskripsi + rating terlengkap dipertahankan.
3. **Normalisasi equipment** — `Body Only` dan `None` digabung menjadi `Bodyweight`.
4. **Pilih kolom aplikasi** — hanya 7 kolom di atas.
5. **Buat teks AI** — gabungan nama + tipe + body part + equipment + level + deskripsi.
6. **Ekspor** ke CSV/JSON/JSONL/SQL.

## Regenerate

Dari folder `web-be`:

```bash
pip install pandas
python scripts/normalize_exercises.py
```

## Import ke database

```bash
mysql -u root -p fitness_app < migrations/2026-11-14_exercises_master.sql
mysql -u root -p fitness_app < data/workouts/exercises_master.sql
```

Atau via phpMyAdmin:

1. Import `migrations/2026-11-14_exercises_master.sql`.
2. Import `data/workouts/exercises_master.csv` ke tabel `exercises`
   (format CSV, UTF-8, centang "first line contains column names").

> `seed.js` tidak men-drop `exercises` karena tidak ada di array `DROP TABLE`.
> Tetapi `seed.js` juga belum membuat tabel ini. Jalankan migration setelah
> setup database baru / setelah `npm run seed`.

## Hubungan ke `workout_items`

Tabel `workout_items` saat ini:

```sql
id, workout_plan_id, exercise_name, sets, reps,
recommended_weight, notes, order_index
```

Mapping dari `exercises`:

| `exercises` | `workout_items` |
|---|---|
| `exercise_name` | `exercise_name` |
| `description` | `notes` (opsional) |
| — | `sets` (diisi trainer/AI) |
| — | `reps` (diisi trainer/AI) |
| — | `recommended_weight` (diisi trainer/AI) |
| — | `order_index` (urutan di plan) |

Contoh membuat workout item dari katalog:

```sql
INSERT INTO workout_items
  (id, workout_plan_id, exercise_name, sets, reps,
   recommended_weight, notes, order_index)
SELECT UUID(), ?, exercise_name, 3, 10, NULL, description, ?
FROM exercises
WHERE exercise_id = 'EX-0001';
```

## Format untuk AI

`exercises_ai.jsonl` — satu objek per latihan:

```json
{
  "id": "EX-0001",
  "name": "1.5-rep push-up",
  "body_part": "Chest",
  "equipment": "Bodyweight",
  "level": "Intermediate",
  "type": "Strength",
  "description": "The 1.5-rep push-up is ...",
  "text": "1.5-rep push-up (Strength, Chest, Bodyweight, Intermediate). The 1.5-rep push-up is ..."
}
```

Kenapa aman untuk AI:

1. **Field eksplisit** — body part, equipment, level, type terpisah.
2. **Ada `text`** — bisa langsung di-embed untuk RAG atau dimasukkan ke prompt.
3. **Tidak ada sets/reps palsu** — AI memilih sets/reps sesuai goal user.
4. **Deskripsi `NULL` aman** — `text` tetap berisi metadata latihan.

Contoh system prompt ada di `ai_prompt.md`.

## Catatan

- 1.545 latihan tidak punya deskripsi; tetap disimpan dengan `description = NULL`.
- Rating tidak dipakai karena 1.857 baris kosong dan skalanya tidak konsisten.
- `Body Only` dan `None` digabung menjadi `Bodyweight`.
- Nama latihan tetap bahasa Inggris sesuai sumber; kategori juga bahasa Inggris.
- Cek lisensi dataset sebelum dipakai produksi/komersial.

## Langkah berikutnya (opsional)

- Tambah `exercise_id` di `workout_items` sebagai FK ke `exercises`.
- Tambah endpoint katalog `GET /exercises?body_part=&equipment=&level=`.
- Tambah filter equipment berdasarkan `client_preferences.equipment_access`.
- Tambah metrik seperti otot sekunder, risiko cedera, atau video demo.
