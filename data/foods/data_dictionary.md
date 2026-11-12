# Data Dictionary — `foods`

Satu tabel untuk **menu Indonesia** dan **menu internasional**.
Satu baris = satu makanan unik per `menu_type`.

**Semua nilai gizi adalah per 100 g.** Tidak ada `serving_size_g` yang
berbeda-beda. Untuk porsi apa pun:

```
nilai_porsi = nilai_per_100g × gram_porsi / 100
```

## Kolom

| Kolom | Tipe | Satuan | Deskripsi |
|---|---|---|---|
| `food_id` | string | — | PK. `IDN-0001` (Indonesia) / `MNU-0001` (internasional). |
| `food_name` | string | — | Nama makanan, sudah dirapikan. |
| `menu_type` | enum | — | `INDONESIA` atau `INTERNATIONAL`. |
| `calories_per_100g` | decimal | kkal/100 g | Energi per 100 g. |
| `protein_g_per_100g` | decimal | g/100 g | Protein per 100 g. |
| `fat_g_per_100g` | decimal | g/100 g | Lemak total per 100 g. |
| `carbs_g_per_100g` | decimal | g/100 g | Karbohidrat total per 100 g. |

## Kenapa per 100 g?

- Dataset Indonesia memang per 100 g.
- Dataset menu internasional aslinya per serving (50–760 g). Nilainya dikonversi
  ke per 100 g **sebelum** diagregasi, supaya:
  - semua makanan bisa dibandingkan setara,
  - AI tidak perlu menebak porsi,
  - aplikasi bisa menghitung porsi berapa pun dengan satu rumus.

## Kenapa hanya 7 kolom?

Kolom mengikuti kebutuhan meal plan FlowFits:

- Nama makanan → `food_name`.
- Pembedaan Indonesia/internasional → `menu_type`.
- Kalori + makro → empat kolom `*_per_100g`.

Kolom porsi per serving, harga, rating, brand, negara, kota, gula, sodium,
gambar, kategori, diet type, dan flag kualitas **tidak dipakai** di meal plan,
jadi tidak disimpan.

## Baris yang dibuang

`foods_rejected.csv` berisi baris yang tidak masuk tabel:

| Alasan | Arti |
|---|---|
| `INVALID_COMPOSITION` | Ada nilai mustahil: negatif, makro >100 g/100 g, atau energi >910 kcal/100 g. |
| `MACRO_ENERGY_MISMATCH` | Kalori tidak cocok dengan `4P + 9L + 4K` di luar toleransi (30 kcal atau 20%). |

Tabel utama hanya berisi baris yang **valid dan konsisten**, sehingga
`calories_per_100g` dan makro bisa dipakai bersama tanpa saling bertentangan.

## Format AI

`foods_ai.jsonl` — satu objek per baris:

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

Gunakan `text` untuk embedding/RAG, atau seluruh objek untuk prompt terstruktur.

## Contoh query

```sql
-- Semua menu Indonesia
SELECT food_id, food_name, calories_per_100g,
       protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
FROM foods
WHERE menu_type = 'INDONESIA'
ORDER BY food_name;

-- Makanan tinggi protein per 100 g
SELECT food_id, food_name, menu_type, protein_g_per_100g
FROM foods
ORDER BY protein_g_per_100g DESC
LIMIT 20;

-- Cari makanan
SELECT food_id, food_name, calories_per_100g,
       protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
FROM foods
WHERE food_name LIKE '%ayam%';

-- Hitung porsi 150 g
SELECT food_name,
       ROUND(calories_per_100g * 150 / 100, 1) AS kalori_150g,
       ROUND(protein_g_per_100g * 150 / 100, 1) AS protein_150g
FROM foods
WHERE food_id = 'IDN-0001';
```

## Catatan

1. Semua nilai per 100 g; tidak ada konversi porsi tersembunyi.
2. Menu internasional adalah agregat median lintas brand/kota.
3. `calories_per_100g` dan makro sudah konsisten.
4. Untuk audit baris yang dibuang, lihat `foods_rejected.csv`.
