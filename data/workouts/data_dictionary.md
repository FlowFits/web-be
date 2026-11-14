# Data Dictionary — `exercises`

Satu tabel katalog latihan untuk workout plan.
Satu baris = satu latihan unik.

## Kolom

| Kolom | Tipe | Deskripsi |
|---|---|---|
| `exercise_id` | string | PK. `EX-0001`, `EX-0002`, ... |
| `exercise_name` | string | Nama latihan, sudah dirapikan. |
| `body_part` | string | Otot/area utama: `Chest`, `Quadriceps`, `Abdominals`, `Shoulders`, `Biceps`, `Triceps`, `Lats`, `Hamstrings`, `Middle Back`, `Lower Back`, `Glutes`, `Calves`, `Forearms`, `Traps`, `Abductors`, `Adductors`, `Neck`. |
| `equipment` | string | Alat: `Barbell`, `Dumbbell`, `Bodyweight`, `Cable`, `Machine`, `Kettlebells`, `Bands`, `Medicine Ball`, `Exercise Ball`, `E-Z Curl Bar`, `Foam Roll`, `Other`. |
| `level` | enum | `Beginner`, `Intermediate`, `Expert`. |
| `exercise_type` | string | `Strength`, `Cardio`, `Stretching`, `Plyometrics`, `Powerlifting`, `Olympic Weightlifting`, `Strongman`. |
| `description` | text / NULL | Deskripsi/instruksi. `NULL` jika sumber tidak punya. |

## Kenapa tidak ada sets/reps?

Dataset hanya menyediakan metadata latihan. Sets, reps, dan beban adalah
bagian dari **program** (workout_items), bukan properti latihan. Jadi katalog
ini menjawab "latihan apa", sedangkan `workout_items` menjawab "berapa set,
reps, dan beban untuk client ini".

## Baris yang digabung

`dedup_log.csv` berisi 44 baris duplikat yang digabung karena judulnya sama
(case/whitespace/tanda baca-insensitive). Contoh:

- `Barbell Curl` vs `Barbell curl-`
- `Otis-Up` vs `Otis-up-`
- `Dumbbell Bench Press` vs `Dumbbell bench press-`

Baris dengan deskripsi + rating terlengkap dipertahankan.

## Format AI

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

Gunakan `text` untuk embedding/RAG, atau seluruh objek untuk prompt terstruktur.

## Contoh query

```sql
-- Latihan chest dengan barbell/dumbbell/bodyweight
SELECT exercise_id, exercise_name, equipment, level
FROM exercises
WHERE body_part = 'Chest'
  AND equipment IN ('Barbell', 'Dumbbell', 'Bodyweight')
  AND level IN ('Beginner', 'Intermediate')
ORDER BY exercise_name;

-- Latihan bodyweight untuk pemula
SELECT exercise_id, exercise_name, body_part
FROM exercises
WHERE equipment = 'Bodyweight'
  AND level = 'Beginner'
ORDER BY body_part, exercise_name;

-- Cari latihan
SELECT exercise_id, exercise_name, body_part, equipment, level
FROM exercises
WHERE exercise_name LIKE '%press%';

-- Buat workout item dari katalog (sets/reps diisi terpisah)
INSERT INTO workout_items
  (id, workout_plan_id, exercise_name, sets, reps,
   recommended_weight, notes, order_index)
SELECT UUID(), ?, exercise_name, 3, 10, NULL, description, ?
FROM exercises
WHERE exercise_id = 'EX-0001';
```

## Catatan

1. `description` bisa `NULL`; itu keterbatasan sumber, bukan data rusak.
2. `Body Only` dan `None` sudah digabung menjadi `Bodyweight`.
3. Rating tidak disimpan karena banyak kosong dan skalanya tidak konsisten.
4. Nama dan kategori tetap bahasa Inggris sesuai sumber.
5. Untuk AI, gunakan `exercises_ai.jsonl` / `exercises_ai.txt`.
