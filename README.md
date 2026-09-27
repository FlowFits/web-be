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
├── database/            # Skrip migrasi database, koneksi pool, skema Supabase
├── middleware/          # Express middleware
│   ├── cors.js          # Cross-Origin Resource Sharing configuration
│   ├── errorHandler.js  # Global API Error & Database exception handler
│   ├── rateLimiter.js   # Proteksi serangan brute-force & abuse
│   └── roleMiddleware.js# Otorisasi berbasis peran (Trainer vs Client)
├── models/              # Definisi model data & validasi entitas
├── routes/              # Routing RESTful API
│   └── api.js           # Endpoint master seluruh modul
├── src/                 # Controller, Service, dan integrasi Gemini API
├── package.json
└── README.md
```

---

## 🔌 Modul & Endpoint API

Seluruh endpoint mengembalikan format standar:
`{ "status": "success" | "fail" | "error", "message": "...", "data": ... }`

| Modul | Endpoint | Metode | Deskripsi |
|---|---|:---:|---|
| **Users** | `/api/users` | `GET`, `POST` | Manajemen akun pengguna & registrasi |
| | `/api/users/:id` | `GET`, `PUT`, `DELETE` | Detail profil, update info, dan penonaktifan |
| **Health Profiles** | `/api/health-profiles` | `GET`, `POST` | Data onboarding (berat, tinggi, target, riwayat) |
| | `/api/health-profiles/:id` | `GET` | Detail profil kesehatan klien |
| **Weekly Plans** | `/api/weekly-plans` | `GET`, `POST` | Rencana mingguan hasil generate AI / PT |
| | `/api/weekly-plans/:id` | `GET` | Detail rencana mingguan per periode |
| **Workout Plans** | `/api/workout-plans` | `GET`, `POST` | Rencana latihan spesifik harian |
| **Workout Items** | `/api/workout-items` | `GET`, `POST` | Gerakan spesifik (nama, set, reps, beban) |
| **Meal Plans** | `/api/meal-plans` | `GET`, `POST` | Target kalori & pembagian porsi makan |
| **Meal Items** | `/api/meal-items` | `GET`, `POST` | Rincian menu makanan rekomendasi |
| **Daily Logs** | `/api/daily-logs` | `GET`, `POST` | Log harian (timbangan berat badan & steps) |
| **Daily Workout Logs**| `/api/daily-workout-logs` | `GET`, `POST` | Checklist pelaksanaan gerakan latihan |
| **Daily Meal Logs** | `/api/daily-meal-logs`| `GET`, `POST` | Checklist kepatuhan konsumsi makanan |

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

# 4. Jalankan server dalam mode development
npm run dev
# atau
node src/index.js
```

### Konfigurasi `.env`
```env
PORT=5000
NODE_ENV=development
DATABASE_URL=postgresql://postgres:...@db.supabase.co:5432/postgres
SUPABASE_URL=https://<project-id>.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
GEMINI_API_KEY=AIzaSy...
JWT_SECRET=your_super_secret_jwt_key
```

---

## 👥 Tim Pengembang

Proyek ini dikembangkan oleh Tim Pengembang **FlowFits** (Backend & AI Service).
