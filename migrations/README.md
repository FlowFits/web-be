# Migrations — Personalization

Daftar migrasi (jalankan berurutan):

| File | Isi |
|---|---|
| [`2026-11-12_personalization.sql`](./2026-11-12_personalization.sql) | tabel riwayat tubuh, preferensi, dan view RAG |
| [`2026-11-14_exercises_master.sql`](./2026-11-14_exercises_master.sql) | master data latihan |
| [`2026-11-20_onboarding_full.sql`](./2026-11-20_onboarding_full.sql) | kolom onboarding mobile lengkap + OTP `type` |
| [`2026-11-22_goal_matrix.sql`](./2026-11-22_goal_matrix.sql) | enum goal diselaraskan dengan matriks Step 1 |
| [`2026-11-22_ai_weekly_plan.sql`](./2026-11-22_ai_weekly_plan.sql) | publish/lock/version weekly plan AI, target langkah harian, laporan mingguan |
| [`2026-11-23_workout_schedule.sql`](./2026-11-23_workout_schedule.sql) | hari latihan pilihan user + cooldown edit jadwal |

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

---

# 2026-11-22 — AI weekly plan, target langkah, laporan mingguan

File: [`2026-11-22_ai_weekly_plan.sql`](./2026-11-22_ai_weekly_plan.sql)

Mendukung alur AI weekly plan:

- Week 1 langsung publish setelah validasi (`review_state = AUTO_WEEK1`).
- Week 2+ publish Senin 06:00; trainer masih boleh edit sampai Senin 23:59.
- Client hanya melihat plan `APPROVED`/`OVERRIDDEN` dengan `published_at <= NOW()`.
- Edit setelah publish tidak menghapus riwayat: item lama di-soft archive dan
  setiap perubahan menyimpan snapshot di `weekly_plan_versions`.
- Target langkah harian deterministik dari BMI/profil, disimpan per tanggal.
- Laporan mingguan immutable dengan skor 60% workout + 40% meal; langkah
  ditampilkan tetapi `step_is_scored = false`.

| Objek | Fungsi |
|---|---|
| `weekly_plans` (+9 kolom) | `review_state`, `publish_at`, `published_at`, `edit_locked_at`, `current_version`, `published_version`, `published_by`, `ai_meta` |
| `workout_items` (+5 kolom) | `exercise_id`, `rest_seconds`, `is_active`, `archived_at`, `version_added` |
| `meal_items` (+5 kolom) | `food_id`, `portion_g`, `is_active`, `archived_at`, `version_added` |
| `daily_step_targets` | target langkah per `(client_id, target_date)` |
| `weekly_reports` | snapshot laporan + skor kepatuhan |
| `weekly_plan_versions` | snapshot plan per versi |
| `ai_generation_jobs` | status job generate AI |

## Cara menerapkan

```bash
mysql -u root fitness_app < migrations/2026-11-22_ai_weekly_plan.sql
```

Migrasi ini idempoten dan sudah disinkronkan ke `database.sql`, `seed.js`,
serta `src/config/migrate.js`.

## Variabel environment baru

```env
OPENAI_API_KEY=
OPENAI_MODEL=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_TIMEOUT_MS=60000
OPENAI_MAX_OUTPUT_TOKENS=8000

SCHEDULER_ENABLED=true
SCHEDULER_INTERVAL_MS=60000
AI_AUTO_GENERATE_WEEKLY=false
AI_AUTO_GENERATE_LIMIT=10
```

`OPENAI_MODEL` sengaja dibiarkan kosong; isi dengan model yang tersedia di
akun OpenAI kamu. Backend tidak meng-hardcode nama model.

## Endpoint baru

| Method | Path | Akses |
|---|---|---|
| `GET` | `/api/v1/ai/status` | trainer |
| `POST` | `/api/v1/ai/weekly-plans/generate` | trainer |
| `GET` | `/api/v1/ai/jobs?clientId=` | trainer |
| `GET` | `/api/v1/ai/jobs/:id` | trainer |
| `POST` | `/api/v1/weekly-plans/:id/publish` | trainer |
| `POST` | `/api/v1/weekly-plans/:id/lock` | trainer |
| `GET` | `/api/v1/weekly-plans/:id/versions` | trainer |
| `GET` | `/api/v1/weekly-plans/:id/reports` | trainer / client pemilik |
| `GET` | `/api/v1/weekly-reports?clientId=` | trainer / client pemilik |
| `POST` | `/api/v1/weekly-reports/generate` | trainer |
| `GET` | `/api/v1/daily-step-targets?clientId=&startDate=&endDate=` | trainer / client pemilik |
| `PUT` | `/api/v1/daily-step-targets` | trainer |

## Test

```bash
npm run test:ai
```

Test ini memakai mock OpenAI (tidak memanggil API berbayar) dan memeriksa
auto-publish week 1, visibility draft, target langkah, skor 60/40,
versioning/soft archive, lock, serta validasi prompt injection.

---

# 2026-11-23 — Jadwal hari latihan

File: [`2026-11-23_workout_schedule.sql`](./2026-11-23_workout_schedule.sql)

Menambahkan jadwal latihan eksplisit per hari:

| Kolom | Fungsi |
|---|---|
| `client_preferences.workout_days` | JSON array hari latihan, mis. `["MONDAY","THURSDAY"]` |
| `client_preferences.schedule_updated_at` | waktu terakhir user mengubah jadwal (cooldown 7 hari) |

Aturan:

- Jumlah hari 2–6 dan harus sama dengan `workout_frequency`.
- AI hanya boleh membuat workout di hari terpilih; hari lain wajib rest.
- Client hanya bisa mengubah jadwal 1x per 7 hari.
- Perubahan jadwal berlaku untuk plan minggu depan yang belum digenerate.
- Trainer tidak bisa mengubah jadwal client dan tidak bisa menambah workout
  di hari rest.
- Client lama tanpa `workout_days` tetap memakai split lama berbasis frekuensi.

Cara menerapkan:

```bash
mysql -u root fitness_app < migrations/2026-11-23_workout_schedule.sql
```

