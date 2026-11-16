# Laporan Normalisasi `exercises`

Tabel aplikasi (lean): **2,874 baris x 7 kolom**.
- Duplikat judul yang digabung: **44 baris**
- Deskripsi kosong: **1,545** (tetap disimpan, `NULL`)
- Rating kosong: **1,857** (rating tidak masuk tabel)

Kolom yang dipakai:
`exercise_id, exercise_name, body_part, equipment, level, exercise_type, description`.

## Sumber data

- Baris mentah: **2,918**
- Nama unik setelah dedupe: **2,874**
- Grup duplikat: **42**
- Judul dirapikan (spasi/tanda hubung): **15**

## Distribusi

### Tipe latihan

- `Strength`: 2,505
- `Stretching`: 147
- `Plyometrics`: 97
- `Powerlifting`: 36
- `Cardio`: 34
- `Olympic Weightlifting`: 34
- `Strongman`: 21

### Body part

- `Abdominals`: 653
- `Quadriceps`: 635
- `Shoulders`: 336
- `Chest`: 258
- `Biceps`: 167
- `Triceps`: 147
- `Lats`: 123
- `Hamstrings`: 119
- `Middle Back`: 114
- `Lower Back`: 95
- `Glutes`: 80
- `Calves`: 46
- `Forearms`: 31
- `Traps`: 24
- `Abductors`: 21
- `Adductors`: 17
- `Neck`: 8

### Equipment

- `Bodyweight`: 1,099
- `Dumbbell`: 508
- `Barbell`: 277
- `Other`: 251
- `Cable`: 223
- `Machine`: 168
- `Kettlebells`: 145
- `Bands`: 98
- `Medicine Ball`: 38
- `Exercise Ball`: 35
- `E-Z Curl Bar`: 21
- `Foam Roll`: 11

### Level

- `Intermediate`: 2,405
- `Beginner`: 456
- `Expert`: 13

## Keputusan normalisasi

1. **Satu tabel** `exercises` untuk katalog latihan.
2. **Hanya kolom yang dibutuhkan workout plan**: nama, body part, equipment,
   level, tipe, deskripsi. Rating, RatingDesc, dan kolom index dibuang.
3. **Dedupe judul** case/whitespace/tanda baca-insensitive; baris dengan
   deskripsi + rating terlengkap dipertahankan. Audit di `dedup_log.csv`.
4. **Equipment `Body Only` dan `None` digabung menjadi `Bodyweight`.**
5. **Tidak ada sets/reps default** karena dataset tidak menyediakannya;
   sets/reps diisi trainer/AI saat menyusun workout plan.

## Catatan

- Deskripsi kosong tetap `NULL`; AI memakai metadata sebagai ringkasan.
- `exercises_ai.jsonl` berisi objek + kalimat siap pakai untuk AI/RAG.
- Untuk workout plan, pilih `exercise_id`, lalu isi sets/reps/weight di
  `workout_items`.
