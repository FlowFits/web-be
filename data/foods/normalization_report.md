# Laporan Normalisasi `foods`

Tabel aplikasi (lean): **1,393 baris x 7 kolom**.
- `INDONESIA`: **1,282**
- `INTERNATIONAL`: **111**
- Dibuang ke `foods_rejected.csv`: **63**

Kolom yang dipakai (semua nilai gizi **per 100 g**):
`food_id, food_name, menu_type, calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g`.

## Sumber data

| Dataset | Baris mentah | Entitas unik | Temuan utama |
|---|---:|---:|---|
| Indonesia (`nutrition.csv`) | 1,346 | 1,342 nama | 90 nama dirapikan; 4 duplikat digabung; 99 kalori tidak cocok dengan makro (>30 kcal) |
| Menu (`food_menu_nutrition_dataset.csv`) | 7,500 | 114 item / 18 brand / 5 negara | 391 kunci menu berulang; 5,733 baris kalori tidak cocok dengan makro (>40 kcal); 48 baris mustahil secara fisik |

Setelah agregasi median per item, tidak ada item menu yang mustahil secara fisik.

## Baris yang dibuang

- `MACRO_ENERGY_MISMATCH`: 59 baris
- `INVALID_COMPOSITION`: 2 baris
- `INVALID_COMPOSITION;MACRO_ENERGY_MISMATCH`: 2 baris

Baris di atas tidak masuk source of truth karena nilai mustahil secara fisik
atau kalori tidak cocok dengan 4P + 9L + 4K. Detailnya ada di `foods_rejected.csv`.

## Keputusan normalisasi

1. **Satu tabel** untuk menu Indonesia + internasional, dengan `menu_type` sebagai pembeda.
2. **Hanya kolom yang dibutuhkan meal plan**: nama, kalori, protein, lemak, karbo.
   Kolom harga, rating, brand, negara, kota, gula, sodium, gambar, dan flag kualitas dibuang.
3. **Semua nilai per 100 g**: tidak ada lagi porsi 100 g vs porsi variatif.
   Menu internasional dikonversi dari per serving ke per 100 g sebelum diagregasi.
4. **Grain**: satu baris = satu makanan unik per sumber. Dataset menu diagregasi dari
   7.500 penawaran menjadi 114 item (median per 100 g).
5. **Dedupe Indonesia**: nama dibandingkan case/whitespace/tanda baca-insensitive;
   baris dengan residual energi terkecil dipertahankan. Audit ada di `dedup_log.csv`.

## Catatan

- Kalori dan makro sudah konsisten (setelah filter), jadi aman dipakai untuk meal plan.
- Untuk porsi X gram: `nilai = nilai_per_100g x X / 100`.
- Dataset menu tetap agregat lintas brand/kota; bukan harga/rating per lokasi.
- `foods_ai.jsonl` berisi objek + kalimat siap pakai untuk AI/RAG.
