# ⚙️ FlowFits Backend — RESTful API Service

<div align="center">

**Server RESTful API untuk Ekosistem Kebugaran FlowFits**  
*Melayani Web Dashboard (Personal Trainer) dan Aplikasi Mobile (Klien) dengan Express.js & MySQL.*

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg?style=flat&logo=node.js)](https://nodejs.org)
[![Express.js](https://img.shields.io/badge/Express.js-5.x-black.svg?style=flat&logo=express)](https://expressjs.com)
[![Database](https://img.shields.io/badge/Database-MySQL%20%2F%20MariaDB-4479A1.svg?style=flat&logo=mysql)](https://www.mysql.com)
[![Auth](https://img.shields.io/badge/Auth-JWT%20%2B%20Bcrypt-orange.svg)]()
[![Architecture](https://img.shields.io/badge/Architecture-Route--Service--Repository-blue.svg)]()

</div>

---

## 📌 Tentang FlowFits Backend

**FlowFits Backend** adalah layanan API backend murni (*headless RESTful API*) yang melayani komunikasi data antara **Web Dashboard Trainer** (Next.js) dan **Aplikasi Mobile Klien** (Flutter).

### Fitur Utama:
1. **Autentikasi & RBAC**: Autentikasi berbasis JWT dengan role `TRAINER` dan `CLIENT`, kontrol kepemilikan data klien binaan (*ownership access control*), serta proteksi rate-limiting.
2. **Perencanaan & Program Latihan**: Pengelolaan program mingguan (*Weekly Plans*), jadwal latihan harian (*Workout Plans* & *Items*), serta nutrisi harian (*Meal Plans* & *Items*).
3. **Pencatatan Harian & Tracking**: Pelacakan langkah dan berat badan (*Daily Logs*), checklist kepatuhan latihan/makanan, serta riwayat statistik perkembangan klien.
4. **Endpoint Agregat Mobile (`/today`)**: Penyediaan ringkasan lengkap sesi hari ini dalam 1 panggilan jaringan untuk performa maksimal pada aplikasi mobile.

---

## 🏗️ Struktur Direktori Proyek

Backend disusun menggunakan pola arsitektur **Route - Service - Repository**:

```text
web-be/
├── middleware/          # Express middleware (Auth, Access Control, CORS, Error Handler, Rate Limiter)
├── models/              # Definisi model & atribut entitas
├── repositories/        # Layer akses database MySQL (Parameterized Queries & Connection Pool)
├── routes/              # Deklarasi router Express (Auth & API v1)
├── scripts/             # Skrip automasi & pengujian (smoke.js, test-today.js)
├── services/            # Layer logika bisnis & orkestrasi data
├── src/
│   ├── app.js           # Konfigurasi aplikasi Express
│   └── config/database.js # Konfigurasi connection pool mysql2/promise
├── API_CONTRACT.md      # Spesifikasi kontrak API lengkap (Single Source of Truth)
├── database.sql         # Skema DDL tabel database
├── seed.js              # Skrip inisialisasi skema & seed data demo
├── package.json
└── README.md
```

---

## 🚀 Cara Menjalankan (Getting Started)

### Prasyarat
- **Node.js** `v18.x` atau lebih baru
- **MySQL / MariaDB** (melalui Laragon, XAMPP, Docker, atau MySQL Server standalone)

### Langkah Instalasi & Menjalankan

```bash
# 1. Masuk ke direktori web-be
cd web-be

# 2. Pasang dependencies
npm install

# 3. Buat file konfigurasi environment
cp .env.example .env
```

Buka file `.env` dan pastikan konfigurasi database dan `JWT_SECRET` telah terisi:
```env
PORT=5000
HOST=0.0.0.0
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=fitness_app
JWT_SECRET=rahasia_jwt_minimal_32_karakter_acak
JWT_EXPIRES_IN=1d
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
LOGIN_RATE_LIMIT_MAX=10
```

> **Tips Generate JWT Secret:**
> ```bash
> node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
> ```

```bash
# 4. Inisialisasi Database & Seeding Data
npm run seed

# 5. Jalankan Server Backend
npm run dev      # Mode development dengan auto-reload
# atau
npm start        # Mode production

# 6. Jalankan Smoke Test Otomatis
npm run smoke    # atau npm test
```

### 📱 Akses dari Device Fisik (Jaringan LAN / Wi-Fi)

Backend secara default mendengarkan koneksi pada **`0.0.0.0`** (seluruh antarmuka jaringan), sehingga perangkat fisik (smartphone Android/iOS) yang terhubung ke jaringan Wi-Fi / LAN yang sama dapat langsung mengakses API:

1. **Cari IP LAN Komputer Host Backend:**
   Buka terminal di komputer host dan jalankan:
   ```cmd
   ipconfig
   ```
   Catat alamat pada **`IPv4 Address`** (contoh: `192.168.110.197`).

2. **Daftar Target URL Akses:**
   | Perangkat / Klien | Target Base URL API |
   |---|---|
   | **Web / Postman (Lokal Host)** | `http://localhost:5000/api/v1` |
   | **Android Emulator** | `http://10.0.2.2:5000/api/v1` |
   | **Device Fisik (Smartphone via Wi-Fi)** | `http://<IP_LAN_HOST>:5000/api/v1` (contoh: `http://192.168.110.197:5000/api/v1`) |

3. **Menjalankan Mobile Flutter pada Device Fisik:**
   ```bash
   flutter run --dart-define=API_BASE_URL=http://<IP_LAN_HOST>:5000/api/v1
   ```

4. **Catatan Windows Firewall:**
   Jika koneksi dari smartphone mengalami timeout, izinkan port 5000 pada Windows Defender Firewall:
   ```cmd
   netsh advfirewall firewall add rule name="FlowFits Backend 5000" dir=in action=allow protocol=TCP localport=5000
   ```
```

---

## 🤖 AI Weekly Plan (OpenAI)

Backend bisa membuat weekly plan (workout + meal) dengan OpenAI, lalu
menjalankan alur publish otomatis:

1. **Week 1** — plan langsung dipublish ke klien setelah validasi
   (`review_state = AUTO_WEEK1`, tanpa approval trainer).
2. **Week 2+** — plan publish otomatis **Senin 06:00**. Trainer masih bisa
   mengedit sampai **Senin 23:59**, lalu sistem mengunci edit.
3. **Target langkah harian** dihitung deterministik dari BMI, goal, activity
   level, dan tipe hari workout. AI tidak boleh mengubah angkanya.
4. **Laporan mingguan** memakai skor `60% workout + 40% meal`. Langkah
   ditampilkan sebagai total aktual/target dan **tidak masuk skor**.
5. Edit setelah publish menyimpan versi baru dan meng-soft-archive item lama,
   jadi riwayat penyelesaian user tidak hilang.
6. **Jadwal hari latihan** dipilih user di Step 2 (2–6 hari). AI hanya membuat
   workout di hari terpilih; hari lain menjadi rest day. Client bisa mengubah
   jadwal maksimal 1x per 7 hari dan perubahan berlaku untuk plan minggu depan.
7. **Target kalori meal plan** dihitung deterministik dari health profile
   (BMR → TDEE → policy goal + BMI), bukan dari AI. BMI abnormal menjadi
   safety/policy layer: underweight mendapat surplus, overweight/obese
   mendapat deficit berbasis persentase TDEE.
8. **Onboarding AI-first**: client tanpa trainer otomatis dibuatkan plan
   pertama saat membuka tab Workout/Meal, dengan loading state, cooldown retry,
   dan lock backend agar tidak terjadi plan ganda.
9. **Evaluasi mingguan human**: ringkasan deterministik dari weekly report
   (workout %, meal %, langkah, berat) + evaluasi AI yang dibuat setelah
   laporan final. Report provisional ditampilkan dengan badge Sementara.
10. **Meal plan per waktu makan**: makanan dikelompokkan per Sarapan, Makan
    Siang, Snack, dan Makan Malam dengan satu tombol selesai per grup; custom
    meal masuk grup Tambahan dan langsung dianggap dikonsumsi.

Isi dulu variabel berikut di `.env`:

```env
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_TIMEOUT_MS=60000
OPENAI_MAX_OUTPUT_TOKENS=8000

SCHEDULER_ENABLED=true
SCHEDULER_INTERVAL_MS=60000
AI_AUTO_GENERATE_WEEKLY=false
AI_AUTO_GENERATE_LIMIT=10

# Upload avatar (Cloudinary)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_AVATAR_FOLDER=flowfits/avatars
AVATAR_MAX_BYTES=2097152
```

`OPENAI_MODEL` wajib diisi dan **tidak di-hardcode**. Kalau kosong, endpoint
AI mengembalikan `503` dengan pesan yang jelas.

Endpoint utama:

| Method | Path | Keterangan |
|---|---|---|
| `GET` | `/api/v1/ai/status` | cek konfigurasi OpenAI |
| `POST` | `/api/v1/ai/weekly-plans/generate` | generate plan (`clientId`, `weekStart?`, `publishMode?`) |
| `GET` | `/api/v1/ai/jobs?clientId=` | riwayat job generate |
| `GET` | `/api/v1/weekly-plans/:id/versions` | riwayat versi plan |
| `GET` | `/api/v1/weekly-plans/:id/reports` | laporan mingguan plan |
| `POST` | `/api/v1/weekly-reports/generate` | buat/refresh laporan |
| `GET` | `/api/v1/daily-step-targets?clientId=&startDate=&endDate=` | target langkah harian |
| `PUT` | `/api/v1/daily-step-targets` | override target oleh trainer |

Test AI memakai mock OpenAI (tanpa biaya):

```bash
npm run test:ai
```

---

## 👥 Akun Seed (Kredensial Demo)

Setelah menjalankan `npm run seed`, database akan terisi dengan 1 akun Trainer dan 3 akun Klien dengan data program mingguan, latihan, makanan, serta riwayat log 7 hari:

> **Password seragam:** `password123`

| Peran | Nama | Email | Karakteristik Data |
|---|---|---|---|
| **TRAINER** | Coach Naufal | `trainer@flowfits.test` | Membimbing klien Bima, Tren, dan Laras |
| **CLIENT** | Bima Sakti | `bima@flowfits.test` | Goal: `MUSCLE_GAIN`, Weight: 78.5 kg, Kepatuhan: ~82% |
| **CLIENT** | Tren Rukmana | `tren@flowfits.test` | Goal: `WEIGHT_LOSS`, Weight: 92.3 kg, Kepatuhan: ~64% |
| **CLIENT** | Laras Maharani | `laras@flowfits.test` | Goal: `MAINTENANCE`, Weight: 55.2 kg, Kepatuhan: ~96% |

---

## 🔌 Tabel Endpoint API (`/api/v1`)

Seluruh respon dibungkus dalam format envelope standar:
- **Sukses (200/201):** `{ "status": "success", "message": "...", "data": ... }`
- **Gagal Klien (4xx):** `{ "status": "fail", "message": "..." }`
- **Error Server (500):** `{ "status": "error", "message": "..." }`

Header autentikasi wajib untuk endpoint ber-token:  
`Authorization: Bearer <JWT_TOKEN>`

| Modul | Method | Endpoint | Akses | Deskripsi |
|---|:---:|---|:---:|---|
| **Health** | `GET` | `/api/health` | Publik | Cek kesehatan server backend |
| **Auth** | `POST` | `/api/v1/auth/register` | Publik | Registrasi akun baru (selalu role `CLIENT`) |
| | `POST` | `/api/v1/auth/login` | Publik | Login & mendapatkan JWT token |
| | `GET` | `/api/v1/auth/me` | Bearer | Data profil user dari token |
| | `POST` | `/api/v1/auth/logout` | Bearer | Logout sesi pengguna |
| **Today Agregat** | `GET` | `/api/v1/today?clientId=&date=` | Bearer | **Single round-trip** data hari ini (workout, meal, logs, status) |
| **Users** | `GET` | `/api/v1/users?q=&role=&limit=&offset=` | Admin | Daftar user dengan filter & pagination (`{ users, pagination }`) |
| | `GET` | `/api/v1/users/:id` | Self/Trainer/Admin | Detail profil user |
| | `POST` | `/api/v1/users` | Admin | Buat user baru (role `ADMIN`/`TRAINER`/`CLIENT`) |
| | `PUT` | `/api/v1/users/:id` | Self/Trainer/Admin | Perbarui profil; admin dapat mengubah `email`, `role`, `password` |
| | `POST` | `/api/v1/users/:id/avatar` | Self/Trainer/Admin | Upload avatar (`multipart/form-data`, field `avatar`) ke Cloudinary |
| | `DELETE` | `/api/v1/users/:id/avatar` | Self/Trainer/Admin | Hapus avatar user |
| | `DELETE` | `/api/v1/users/:id` | Admin | Hapus user (guard admin terakhir & akun sendiri) |
| **Health Profile**| `GET` | `/api/v1/health-profile?userId=` | Self/Trainer | Ambil profil kesehatan klien |
| | `POST` | `/api/v1/health-profile` | Self/Trainer | Buat profil kesehatan |
| | `PUT` | `/api/v1/health-profile` | Self/Trainer | Upsert profil kesehatan |
| | `DELETE` | `/api/v1/health-profile?userId=` | Self/Trainer | Hapus profil kesehatan |
| **Trainer Clients**| `GET` | `/api/v1/trainer/clients` | Trainer | Daftar klien binaan + statistik kepatuhan 7 hari |
| | `POST` | `/api/v1/trainer/clients` | Trainer | Tambahkan relasi trainer-klien |
| | `DELETE` | `/api/v1/trainer/clients/:clientId` | Trainer | Hapus relasi klien dari trainer |
| **Weekly Plans** | `GET` | `/api/v1/weekly-plans?clientId=&trainerId=&limit=` | Self/Trainer/Admin | Admin melihat semua plan + filter; trainer melihat miliknya; klien hanya yang published |
| | `POST` | `/api/v1/weekly-plans` | Admin/Trainer | Buat rencana mingguan baru (admin boleh isi `trainerId`) |
| | `GET` | `/api/v1/weekly-plans/:id` | Self/Trainer/Admin | Detail lengkap rencana mingguan beserta item |
| | `PUT` | `/api/v1/weekly-plans/:id/override` | Admin/Trainer | Override/modifikasi rencana |
| | `PATCH` | `/api/v1/weekly-plans/:id/approve` | Admin/Trainer | Setujui (*approve*) rencana mingguan |
| | `DELETE` | `/api/v1/weekly-plans/:id` | Admin/Trainer | Hapus rencana mingguan |
| | `POST` | `/api/v1/weekly-plans/:id/publish` | Admin/Trainer | Publikasikan rencana mingguan |
| | `POST` | `/api/v1/weekly-plans/:id/lock` | Admin/Trainer | Kunci rencana mingguan |
| | `GET` | `/api/v1/weekly-plans/:id/versions` | Admin/Trainer | Riwayat versi rencana mingguan |
| **Workout Plans** | `GET` | `/api/v1/workout-plans?weeklyPlanId=` | Self/Trainer/Admin | Daftar sesi workout per minggu |
| | `POST` | `/api/v1/workout-plans` | Admin/Trainer | Buat sesi workout harian |
| | `GET` | `/api/v1/workout-plans/:id` | Self/Trainer/Admin | Detail sesi workout beserta gerakan |
| | `PUT` | `/api/v1/workout-plans/:id/items` | Admin/Trainer | Perbarui seluruh item gerakan dalam sesi |
| | `DELETE` | `/api/v1/workout-plans/:id` | Admin/Trainer | Hapus sesi workout |
| **Workout Items** | `GET` | `/api/v1/workout-items?workoutPlanId=` | Self/Trainer/Admin | Daftar item gerakan |
| | `POST` | `/api/v1/workout-items` | Admin/Trainer | Tambah satu item gerakan |
| | `DELETE` | `/api/v1/workout-items/:id` | Admin/Trainer | Hapus satu item gerakan |
| **Meal Plans** | `GET` | `/api/v1/meal-plans?weeklyPlanId=` | Self/Trainer/Admin | Daftar target meal per minggu |
| | `POST` | `/api/v1/meal-plans` | Admin/Trainer | Buat target nutrisi harian |
| | `GET` | `/api/v1/meal-plans/:id` | Self/Trainer/Admin | Detail meal plan beserta menu |
| | `PUT` | `/api/v1/meal-plans/:id/items` | Admin/Trainer | Perbarui seluruh menu dalam meal plan |
| | `DELETE` | `/api/v1/meal-plans/:id` | Admin/Trainer | Hapus meal plan |
| **Meal Items** | `GET` | `/api/v1/meal-items?mealPlanId=` | Self/Trainer/Admin | Daftar menu makanan |
| | `POST` | `/api/v1/meal-items` | Admin/Trainer | Tambah satu item menu makanan |
| | `DELETE` | `/api/v1/meal-items/:id` | Admin/Trainer | Hapus satu item menu |
| **Daily Logs** | `GET` | `/api/v1/daily-logs?clientId=&date=\|days=` | Self/Trainer | Ambil riwayat log harian klien |
| | `POST` | `/api/v1/daily-logs` | Self/Trainer | Upsert log harian (berat & langkah) |
| | `POST` | `/api/v1/daily-logs/workout` | Self/Trainer | Toggle checklist penyelesaian latihan |
| | `POST` | `/api/v1/daily-logs/meal` | Self/Trainer | Toggle checklist kepatuhan menu makan |
| | `GET` | `/api/v1/daily-logs/:id/workout-progress` | Self/Trainer | Progres checklist workout harian |
| | `GET` | `/api/v1/daily-logs/:id/meal-progress` | Self/Trainer | Progres checklist meal harian |
| **Client Stats** | `GET` | `/api/v1/clients/:clientId/stats?days=` | Self/Trainer | Riwayat tren bobot & rata-rata langkah |
| **Weekly Reports** | `GET` | `/api/v1/weekly-reports?clientId=&limit=` | Self/Trainer/Admin | Admin tanpa `clientId` mendapat semua laporan; non-admin wajib `clientId` |
| | `POST` | `/api/v1/weekly-reports/generate` | Admin/Trainer | Generate/refresh laporan dari plan published (`weeklyPlanId`, `force?`) |
| | `GET` | `/api/v1/weekly-reports/:id` | Self/Trainer/Admin | Detail laporan mingguan |
| | `PATCH` | `/api/v1/weekly-reports/:id` | Admin/Trainer | Update `aiEvaluation`, `isProvisional`, atau `reportJson` |
| | `DELETE` | `/api/v1/weekly-reports/:id` | Admin/Trainer | Hapus laporan mingguan |
| **Katalog Makanan** | `GET` | `/api/v1/foods?q=&menuType=&grams=&limit=&offset=` | Bearer | Cari katalog makanan + nutrisi per 100g/porsi |
| | `GET` | `/api/v1/foods/:foodId` | Bearer | Detail makanan |
| | `POST` | `/api/v1/foods` | Admin | Tambah makanan (`IDN-xxxx`/`MNU-xxxx` otomatis) |
| | `PUT` | `/api/v1/foods/:foodId` | Admin | Perbarui makanan (validasi duplikat nama per menu) |
| | `DELETE` | `/api/v1/foods/:foodId` | Admin | Hapus makanan dari katalog |
| **Katalog Latihan** | `GET` | `/api/v1/exercises?q=&bodyPart=&equipment=&level=&exerciseType=&limit=&offset=` | Bearer | Cari katalog latihan + opsi filter |
| | `GET` | `/api/v1/exercises/:exerciseId` | Bearer | Detail latihan |
| | `POST` | `/api/v1/exercises` | Admin | Tambah latihan (`EX-xxxx` otomatis) |
| | `PUT` | `/api/v1/exercises/:exerciseId` | Admin | Perbarui latihan (validasi nama unik) |
| | `DELETE` | `/api/v1/exercises/:exerciseId` | Admin | Hapus latihan dari katalog |

> 📖 **Dokumentasi Lengkap:**  
> Untuk contoh payload JSON, skema respon rinci, error codes, dan integrasi Flutter/Next.js, silakan buka dokumen **[API_CONTRACT.md](API_CONTRACT.md)**.


---

## 👥 Pembagian Tugas & Fitur per Branch (`web-be`)

| Anggota | Branch | Fitur & Tanggung Jawab di `web-be` |
|---|---|---|
| **Naufal Rakha Putra** | `dev-naufal` | Setup arsitektur Route–Service–Repository, JWT auth & RBAC/ownership access control, CORS & rate limiting, transaksi atomik, master dataset & API **`foods`** + **3-stage AI Food Estimator** (`/foods/estimate`), API **`exercises`**, Gmail SMTP OTP berdesain FlowFits, onboarding week-1 tanpa trainer, auto-migration, seed script, API contract checker & CI pipeline |
| **Andra (`ShiKuro01`)** | `dev-andra` | Skema database `database.sql`, `ClientPreferenceService` & jadwal latihan dengan cooldown, **AI Weekly Plan Generator** (`AIWeeklyPlanService`) dengan auto-scaling porsi & retry, kebijakan kalori berbasis BMI + unit test, fitur OTP & reset password, serta `smoke.js` & `test-today.js` |
| **Nada (`Nadaarina`)** | `dev-nada` | Inisialisasi server Express.js awal, sinkronisasi struktur backend, dan implementasi endpoint awal **Trainer Clients** & **Weekly Plans** |
| **Rayya (`tzrayya`)** | `dev-rayya` | Penambahan dependensi `bcrypt` & `mysql2`, serta implementasi awal API **Auth** dan **Health Profile** |
