# ⚙️ FlowFits Backend — RESTful API & Intelligent Service

<div align="center">

**Server Backend & Layanan Integrasi AI (Gemini) untuk Ekosistem FlowFits**  
*Pusat logika bisnis, penyimpanan data terenkripsi, dan orkestrasi penyusunan program kebugaran otomatis.*

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-green.svg?style=flat&logo=node.js)](https://nodejs.org)
[![Express.js](https://img.shields.io/badge/Express.js-4.x-black.svg?style=flat&logo=express)](https://expressjs.com)
[![Database](https://img.shields.io/badge/Database-PostgreSQL%20%2F%20Supabase-3ECF8E.svg?style=flat&logo=supabase)](https://supabase.com)
[![AI Engine](https://img.shields.io/badge/AI-Google%20Gemini%20API-4285F4.svg?style=flat&logo=google)](https://ai.google.dev)
[![Architecture](https://img.shields.io/badge/Architecture-CSR%20(Controller--Service--Repository)-orange.svg)]()

</div>

---

## 📌 Tentang FlowFits Backend

**FlowFits Backend** bertindak sebagai *Logic & Data Service* murni (tanpa rendering UI) yang melayani aplikasi **Web Dashboard (Personal Trainer)** dan aplikasi **Mobile (Klien)**. 

### Peran Utama Sistem:
1. **Controller & Service Layer**: Menerima request HTTP, melakukan validasi skema ketat, memproses logika bisnis kebugaran, dan mengembalikan respons JSON standar.
2. **Repository & Database**: Mengelola relasi data antara Personal Trainer dan Klien (Supabase PostgreSQL) dengan Row Level Security (RLS).
3. **AI Gateway (Gemini API)**: Menjadi perantara aman antara klien dan Google Gemini API guna menjaga kerahasiaan API Key, memvalidasi luaran terstruktur (*Structured Outputs*), serta mencegah eksploitasi *prompt injection*.

---

## 🏗️ Arsitektur & Struktur Direktori

Sistem backend menggunakan arsitektur **CSR (Controller-Service-Repository)** modular berbasis fitur (*Feature-First*):

```text
web-be/
├── database.sql          # Struktur tabel + data awal (MariaDB)
├── middleware/          # Express middleware
│   ├── cors.js          # Cross-Origin Sharing configuration
│   ├── errorHandler.js  # Global API Error handler
│   ├── logger.js        # Request logger
│   ├── rateLimiter.js   # Proteksi brute-force & abuse
│   ├── authMiddleware.js# Verifikasi JWT
│   └── roleMiddleware.js# Otorisasi berbasis peran (Trainer vs Client)
├── models/              # Definisi model data & validasi entitas
├── repositories/        # Query SQL per tabel
├── services/            # Logika bisnis
├── routes/              # Routing RESTful API
│   ├── api.js           # Endpoint master seluruh modul
│   └── auth.js          # Register, login, me, logout
├── src/
│   ├── app.js           # Entry point (middleware, router, listen)
│   └── config/database.js # Koneksi pool MySQL
├── .env.example
├── package.json
└── README.md
```

---

## 🔌 Modul & Endpoint API

Seluruh endpoint mengembalikan format standar:
`{ "status": "success" | "fail" | "error", "message": "...", "data": ... }`

| Modul | Endpoint | Metode | Deskripsi |
|---|---|:---:|---|
| **Auth** | `/api/v1/auth/register` | `POST` | Registrasi (email, password, fullName, role) |
| | `/api/v1/auth/login` | `POST` | Login, balik JWT + user |
| | `/api/v1/auth/me` | `GET` | Data user dari token (Bearer) |
| | `/api/v1/auth/logout` | `POST` | Logout |
| **Users** | `/api/v1/users` | `GET`, `POST` | Daftar user & buat user |
| | `/api/v1/users/:id` | `GET`, `PUT`, `DELETE` | Detail, update, hapus user |
| **Health Profile** | `/api/v1/health-profile?userId=` | `GET`, `DELETE` | Ambil / hapus profil kesehatan |
| | `/api/v1/health-profile` | `POST`, `PUT` | Buat / upsert profil (body: `userId` + data) |
| **Weekly Plans** | `/api/v1/weekly-plans?clientId=\|trainerId=` | `GET` | Daftar rencana mingguan |
| | `/api/v1/weekly-plans` | `POST` | Buat rencana mingguan |
| | `/api/v1/weekly-plans/:id` | `GET`, `DELETE` | Detail / hapus rencana |
| | `/api/v1/weekly-plans/:id/override` | `PUT` | Manual override oleh trainer |
| | `/api/v1/weekly-plans/:id/approve` | `PATCH` | Approve rencana |
| **Trainer Clients** | `/api/v1/trainer/clients?trainerId=` | `GET` | Daftar klien + statistik kepatuhan |
| | `/api/v1/trainer/clients` | `POST` | Tambah relasi trainer-klien |
| | `/api/v1/trainer/clients/:clientId?trainerId=` | `DELETE` | Hapus relasi |
| **Workout Plans** | `/api/v1/workout-plans?weeklyPlanId=` | `GET`, `POST` | Rencana latihan harian |
| | `/api/v1/workout-plans/:id` | `GET`, `DELETE` | Detail / hapus |
| | `/api/v1/workout-plans/:id/items` | `PUT` | Ganti seluruh item latihan |
| **Workout Items** | `/api/v1/workout-items?workoutPlanId=` | `GET`, `POST` | Gerakan (nama, set, reps, beban) |
| | `/api/v1/workout-items/:id` | `GET`, `DELETE` | Detail / hapus gerakan |
| **Meal Plans** | `/api/v1/meal-plans?weeklyPlanId=` | `GET`, `POST` | Target kalori & makro per hari |
| | `/api/v1/meal-plans/:id` | `GET`, `DELETE` | Detail / hapus |
| | `/api/v1/meal-plans/:id/items` | `PUT` | Ganti seluruh item makanan |
| **Meal Items** | `/api/v1/meal-items?mealPlanId=` | `GET`, `POST` | Rincian menu makanan |
| | `/api/v1/meal-items/:id` | `GET`, `DELETE` | Detail / hapus menu |
| **Daily Logs** | `/api/v1/daily-logs?clientId=&date\|startDate\|days=` | `GET` | Log harian klien |
| | `/api/v1/daily-logs` | `POST` | Upsert log harian |
| | `/api/v1/daily-logs/workout` | `POST` | Checklist gerakan latihan |
| | `/api/v1/daily-logs/meal` | `POST` | Checklist kepatuhan makan |
| | `/api/v1/daily-logs/:id/workout-progress` | `GET` | Progress workout harian |
| | `/api/v1/daily-logs/:id/meal-progress` | `GET` | Progress meal harian |
| **Client Stats** | `/api/v1/clients/:clientId/stats?days=` | `GET` | Riwayat berat & langkah |
| **Health Check** | `/api/health` | `GET` | Status server |

---

## 🤖 Integrasi AI & Keamanan (Gemini API)

- **Structured Outputs (JSON Schema Enforcement)**: Memaksa respons dari Gemini API mematuhi skema JSON yang didefinisikan secara eksplisit (`responseSchema`) untuk latihan mingguan dan nutrisi.
- **Prompt Injection Defense**: Memisahkan instruksi sistem dari input pengguna, mengkarantina data klien dalam delimiter khusus, dan memperlakukan input pengguna murni sebagai parameter data.
- **Background Push Notification Trigger**: Setelah rencana mingguan divalidasi oleh Personal Trainer, backend memicu Firebase Cloud Messaging (FCM) ke perangkat klien.

---

## 🚀 Memulai (Getting Started)

### Prasyarat
- Node.js `v18.x` atau lebih baru
- NPM / Yarn
- Akun Supabase (Database URL & Service Key)
- Google Gemini API Key

### Instalasi & Menjalankan

```bash
# 1. Masuk ke direktori web-be
cd web-be

# 2. Pasang dependencies
npm install

# 3. Konfigurasi file environment
cp .env.example .env
# lalu isi JWT_SECRET (wajib, generate: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")

# 4. Buat database & tabel (MySQL/MariaDB)
mysql -u root -p < database.sql

# 5. Jalankan server
npm run dev
# atau
npm start
```

### Konfigurasi `.env`
```env
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=fitness_app
JWT_SECRET=<64+ karakter acak, wajib diisi>
JWT_EXPIRES_IN=1d
```

---

## 👥 Tim Pengembang

Proyek ini dikembangkan oleh Tim Pengembang **FlowFits** (Backend & AI Service).
