# Migrations — Personalization

Daftar migrasi (jalankan berurutan):

| File | Isi |
|---|---|
| [`2026-11-12_personalization.sql`](./2026-11-12_personalization.sql) | tabel riwayat tubuh, preferensi, dan view RAG |
| [`2026-11-14_exercises_master.sql`](./2026-11-14_exercises_master.sql) | master data latihan |
| [`2026-11-20_onboarding_full.sql`](./2026-11-20_onboarding_full.sql) | kolom onboarding mobile lengkap + OTP `type` |
| [`2026-11-22_goal_matrix.sql`](./2026-11-22_goal_matrix.sql) | enum goal diselaraskan dengan matriks Step 1 |

---

# 2026-11-12 — Personalization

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

---

# 2026-11-20 — Onboarding mobile lengkap

File: [`2026-11-20_onboarding_full.sql`](./2026-11-20_onboarding_full.sql)

Tujuan: **seluruh** jawaban onboarding mobile (Step 1–3) tersimpan di backend
sehingga AI punya konteks personalisasi lengkap, bukan hanya potongan data.

| Objek | Kolom | Asal data |
|---|---|---|
| `health_profiles` | `bmi` | Step 1 (turunan berat/tinggi) |
| `client_preferences` | `workout_frequency`, `session_duration`, `workout_styles` | Step 2 |
| `client_preferences` | `meal_frequency`, `supplements` | Step 3 |
| `verification` | `type` | OTP `register` vs `forget-password` |
| `v_client_personalization` | seluruh kolom di atas | konteks RAG |

`bmi` dipakai untuk logika program awal (mis. obese → latihan ringan,
underweight → bulking) dan ikut terkirim ke AI.

## Catatan penerapan

- File ini **idempoten**: setiap `ALTER` dijaga lewat `information_schema`,
  jadi aman dijalankan berulang.
- MySQL 8.0.30 tidak mendukung `ADD COLUMN IF NOT EXISTS` (itu sintaks
  MariaDB), karena itu dipakai helper procedure sementara.
- Karena memakai `DATABASE()`, saat `source` harus menyebut database target:

```bash
mysql -u root fitness_app < migrations/2026-11-20_onboarding_full.sql
```

- Sudah disinkronkan ke `database.sql` dan `seed.js` (206 kolom, 0 diff).

## Perubahan kode yang menyertai

| Layer | File | Perubahan |
|---|---|---|
| Repo | `repositories/ClientPreferenceRepository.js` | CRUD `client_preferences` (JSON serialize/format) |
| Service | `services/ClientPreferenceService.js` | validasi + normalisasi label UI → enum |
| Route | `routes/api.js` | `GET/PUT /client-preferences` |
| Repo/Service | `HealthProfileRepository.js`, `HealthProfileService.js` | simpan & validasi `bmi` (5–100) |
| Auth | `services/AuthService.js`, `services/OtpService.js`, `repositories/OtpRepository.js` | OTP register (flag `emailVerification`) + OTP bertipe |
| Mobile | `health_profile_step3_screen.dart` | kartu Halal terpisah, `Omnivore`, kirim `bmi` + preferensi |
| Mobile | `client_preferences_*`, `auth_*`, `verify_code_screen.dart`, `forgot_password_screen.dart`, `reset_password_screen.dart` | integrasi OTP & lupa password |

---

# 2026-11-22 — Matriks goal health profile

File: [`2026-11-22_goal_matrix.sql`](./2026-11-22_goal_matrix.sql)

Menyelaraskan `health_profiles.goal` dengan empat pilihan di Step 1:

| Label mobile | Nilai DB |
|---|---|
| Weight Loss | `WEIGHT_LOSS` |
| Muscle Gain | `MUSCLE_GAIN` |
| Recomposition | `RECOMPOSITION` |
| Endurance | `ENDURANCE` |
| (data lama) | `MAINTENANCE` |

Sebelumnya Recomposition dan Endurance dipetakan ke `MAINTENANCE`,
sehingga halaman Profile tidak bisa menampilkan pilihan user dengan benar.

## Perubahan kode yang menyertai

| Layer | File | Perubahan |
|---|---|---|
| DB | `database.sql`, `seed.js` | enum `goal` ditambah `RECOMPOSITION`, `ENDURANCE` |
| Service | `services/HealthProfileService.js` | validasi menerima 5 nilai goal |
| Mobile | `health_profile_step3_screen.dart` | mapping Recomposition/Endurance tidak lagi ke MAINTENANCE |
| Mobile | `profile_page.dart` | pill target mengikuti 4 pilihan matriks + fallback data lama |

