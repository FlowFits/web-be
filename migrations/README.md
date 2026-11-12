# Migrations — Personalization

File: [`2026-11-12_personalization.sql`](./2026-11-12_personalization.sql)

Menambahkan penyimpanan untuk **riwayat & kondisi tubuh user** yang dipakai
personalisasi AI (meal plan, workout plan, weekly overview):

| Objek | Fungsi |
|---|---|
| `health_profiles` (+6 kolom) | `age`, `gender`, `activity_level`, `experience_level`, `target_weight_kg`, `target_date` — bahan BMR/TDEE |
| `client_health_histories` | riwayat penyakit, cedera, operasi, obat, alergi (banyak baris) |
| `client_body_measurements` | riwayat berat, body fat, lingkar badan (time series) |
| `client_preferences` | pola diet, halal, food dislike/intolerance, budget, waktu masak, alat, jam tidur, ketersediaan waktu |
| `v_client_personalization` | view gabungan siap dipakai sebagai konteks RAG |

## Cara menerapkan

```bash
# dari folder web-be, dengan MySQL/MariaDB (XAMPP) sedang jalan
mysql -u root -p fitness_app < migrations/2026-11-12_personalization.sql
```

Atau buka file SQL-nya di phpMyAdmin → pilih database `fitness_app` → Import.

## ⚠️ Wajib: sinkronkan dengan `seed.js`

`seed.js` melakukan `DROP TABLE` lalu `CREATE TABLE` ulang. Kalau DDL di atas
hanya dijalankan manual, **semua tabel baru akan hilang setiap `npm run seed`**.

Yang harus dilakukan teman backend:

1. Salin blok `CREATE TABLE client_health_histories`,
   `client_body_measurements`, dan `client_preferences` ke dalam
   `createSchema()` di `seed.js` (setelah `daily_meal_logs`).
2. Tambahkan 6 kolom baru di `CREATE TABLE health_profiles` pada `seed.js`
   dan `database.sql`.
3. Tambahkan `CREATE OR REPLACE VIEW v_client_personalization` di akhir
   `createSchema()`.
4. Pastikan urutan DROP di `seed.js` men-drop tabel baru lebih dulu:

```js
// di array DROP TABLE, tambahkan sebelum weekly_plans:
`DROP VIEW IF EXISTS v_client_personalization`,
`DROP TABLE IF EXISTS client_preferences`,
`DROP TABLE IF EXISTS client_body_measurements`,
`DROP TABLE IF EXISTS client_health_histories`,
```

## Yang perlu diubah setelah tabel ada

| Layer | File | Perubahan |
|---|---|---|
| Model | `models/HealthProfile.js` | tambah `age`, `gender`, `activityLevel`, `experienceLevel`, `targetWeightKg`, `targetDate` |
| Repo | `repositories/HealthProfileRepository.js` | masukkan kolom baru ke `INSERT`/`UPDATE`/`SELECT` |
| Service | `services/HealthProfileService.js` | validasi `age` (10–120), `gender`, `activityLevel`, `experienceLevel` |
| Mobile | `health_profile_step2_screen.dart` | kirim `age` & `gender` dari step 1 (sekarang dibuang) |
| Mobile | `health_profile_remote_data_source.dart` | tambah field ke payload `saveProfile` |

## Catatan kompatibilitas

- `ADD COLUMN IF NOT EXISTS` dan `CHECK` didukung MariaDB 10.4 (XAMPP).
  Untuk MySQL 8, hapus `IF NOT EXISTS`; untuk MySQL < 8.0.16, `CHECK`
  hanya di-parse dan tidak ditegakkan.
- `JSON` di MariaDB 10.4 adalah alias `LONGTEXT`, jadi tidak ada operator
  JSON native — parsing dilakukan di Node (`JSON.parse`).
- `UNIQUE (user_id, measured_at)` membatasi satu pengukuran per hari.
  Kalau butuh pagi/sore, hapus UNIQUE tersebut dan sisakan index biasa.
