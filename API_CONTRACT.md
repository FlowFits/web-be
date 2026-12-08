# FlowFits — API Contract & Specification

Dokumen ini merupakan kontrak resmi (*Single Source of Truth*) antarmuka pemrograman aplikasi (API) antara **Backend (`web-be`)**, **Web Frontend (`web-fe`)**, dan **Mobile Flutter (`mobile-flutter`)**.

---

## 1. Konvensi Umum

### 1.1 Base URL
| Target Lingkungan | Base URL API |
|---|---|
| **Web Dev / Localhost** | `http://localhost:5000/api/v1` |
| **Android Emulator** | `http://10.0.2.2:5000/api/v1` |
| **Physical Device (LAN)** | `http://<IP_LAN_HOST>:5000/api/v1` |
| **Health Check (Public)** | `http://localhost:5000/api/health` |

> 💡 **Petunjuk Device Fisik:**  
> Backend mendengarkan pada `0.0.0.0` (seluruh interface). Ambil IP komputer host via `ipconfig` (IPv4, misalnya `192.168.110.197`).  
> Jalankan Flutter di device fisik dengan perintah:  
> `flutter run --dart-define=API_BASE_URL=http://<IP_LAN_HOST>:5000/api/v1`

### 1.2 Header Standar
- **Content-Type**: `application/json` (ukuran maksimal payload: `10kb`)
- **Authorization**: `Bearer <JWT_TOKEN>` (wajib untuk seluruh endpoint di bawah `/api/v1/` kecuali registrasi dan login publik)
- **Idempotency-Key (Opsional / P1)**: UUID string untuk operasi `POST /daily-logs/workout` dan `POST /daily-logs/meal` untuk mencegah duplikasi saat offline retry.

### 1.3 Format Respon Standar (Envelope)

#### Respon Sukses (HTTP 200 / 201)
```json
{
  "status": "success",
  "message": "Pesan deskriptif keberhasilan",
  "data": { ... } // Objek atau array data, atau null jika tidak ada data balikan
}
```

#### Respon Gagal Klien (HTTP 400 / 401 / 403 / 404 / 429)
```json
{
  "status": "fail",
  "message": "Pesan error validasi atau otorisasi"
}
```

#### Respon Error Server (HTTP 500)
```json
{
  "status": "error",
  "message": "Internal Server Error"
}
```

### 1.4 Rate Limiting & CORS
- **Rate Limit Login**: Maksimal 10 kali percobaan gagal per 15 menit per IP (`skipSuccessfulRequests: true`).
- **Rate Limit Global**: Maksimal 100 request per 15 menit per IP.
- **CORS**: Whitelist otomatis mengizinkan `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:5173`, `http://127.0.0.1:5173`. Request tanpa origin (seperti mobile app, curl, server-to-server) selalu diizinkan.

---

## 2. Kredensial Akun Seed (Database Demo)

Database telah dilengkapi data awal melalui skrip `npm run seed`. Semua akun menggunakan password yang sama:

> **Password default:** `password123`

| Peran | Nama Lengkap | Email | ID / Karakteristik Data |
|---|---|---|---|
| **TRAINER** | Coach Naufal | `trainer@flowfits.test` | Memiliki 3 klien binaan (`bima`, `tren`, `laras`) |
| **CLIENT** | Bima Sakti | `bima@flowfits.test` | Goal: `MUSCLE_GAIN`, Weight: 78.5 kg, Compliance Target: ~82% |
| **CLIENT** | Tren Rukmana | `tren@flowfits.test` | Goal: `WEIGHT_LOSS`, Weight: 92.3 kg, Compliance Target: ~64% |
| **CLIENT** | Laras Maharani | `laras@flowfits.test` | Goal: `MAINTENANCE`, Weight: 55.2 kg, Compliance Target: ~96% |

Setiap klien seed telah memiliki:
1. 1 `health_profile` lengkap.
2. 1 `weekly_plan` aktif dengan status `APPROVED`.
3. 7 `workout_plans` (masing-masing 3 latihan per hari).
4. 7 `meal_plans` (masing-masing 3 menu makan per hari).
5. 7 hari riwayat `daily_logs` beserta progres checklist latihan dan makanan.

---

## 3. Catatan Integrasi Kritis (Cross-Platform Blockers)

> [!IMPORTANT]
> 1. **Nama Field Registrasi:** Backend mengekspektasikan **`fullName`** (camelCase), BUKAN `full_name`.
> 2. **Peran Akun Baru:** Endpoint `POST /auth/register` selalu membuat user dengan role **`CLIENT`**. Trainer hanya dibuat melalui seeding database atau pembuatan manual oleh admin.
> 3. **Parsing Data Profil (`/auth/me`):** Balikan dari `/auth/me` terbungkus dalam `data.user`. Pastikan klien membaca `response.data.data.user`, bukan langsung `response.data.data`.
> 4. **Token Expiry:** Masa aktif token adalah **`1d` (24 jam)**. Backend tidak menyediakan refresh token. Jika menerima `401 Unauthorized`, aplikasi harus menghapus token lokal dan mengarahkan pengguna ke halaman login.

---

## 4. Spesifikasi Lengkap Endpoint

### 4.1 Autentikasi (`/api/v1/auth`)

#### 1. Register Akun Klien
- **Method / Endpoint:** `POST /api/v1/auth/register`
- **Auth:** Publik
- **Request Body:**
  ```json
  {
    "email": "client_baru@flowfits.test",
    "password": "password123",
    "fullName": "Klien Baru"
  }
  ```
- **Response Sukses (201 Created):**
  ```json
  {
    "status": "success",
    "message": "Register berhasil",
    "data": {
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI...",
      "user": {
        "id": "e2d784bb-7fbf-40ea-a128-444a1fa6ff6b",
        "email": "client_baru@flowfits.test",
        "full_name": "Klien Baru",
        "role": "CLIENT",
        "avatar_url": null,
        "created_at": "2026-11-01T06:00:00.000Z",
        "updated_at": "2026-11-01T06:00:00.000Z"
      }
    }
  }
  ```
- **Response Error (400 Bad Request):**
  ```json
  {
    "status": "fail",
    "message": "email, password, dan fullName wajib diisi" // atau "Email sudah terdaftar"
  }
  ```

---

#### 2. Login
- **Method / Endpoint:** `POST /api/v1/auth/login`
- **Auth:** Publik (Rate limit: 10 fail / 15 menit)
- **Request Body:**
  ```json
  {
    "email": "trainer@flowfits.test",
    "password": "password123"
  }
  ```
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Login berhasil",
    "data": {
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI...",
      "user": {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "email": "trainer@flowfits.test",
        "full_name": "Coach Naufal",
        "role": "TRAINER",
        "avatar_url": null,
        "created_at": "2026-11-01T00:00:00.000Z",
        "updated_at": "2026-11-01T00:00:00.000Z"
      }
    }
  }
  ```
- **Response Error (401 Unauthorized):**
  ```json
  {
    "status": "fail",
    "message": "Email atau password salah"
  }
  ```

---

#### 3. Ambil Profil User yang Sedang Login
- **Method / Endpoint:** `GET /api/v1/auth/me`
- **Auth:** Bearer Token
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "User data berhasil diambil",
    "data": {
      "user": {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "email": "trainer@flowfits.test",
        "full_name": "Coach Naufal",
        "role": "TRAINER",
        "avatar_url": null,
        "created_at": "2026-11-01T00:00:00.000Z",
        "updated_at": "2026-11-01T00:00:00.000Z"
      }
    }
  }
  ```
- **Response Error (401 Unauthorized):**
  ```json
  {
    "status": "fail",
    "message": "Token tidak valid" // atau "Token sudah expired" / "Token tidak ditemukan"
  }
  ```

---

#### 4. Logout
- **Method / Endpoint:** `POST /api/v1/auth/logout`
- **Auth:** Publik / Bearer Token
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Logout berhasil",
    "data": null
  }
  ```

---

### 4.2 Manajemen User (`/api/v1/users`)

#### 1. Ambil Semua User
- **Method / Endpoint:** `GET /api/v1/users`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Daftar user berhasil diambil",
    "data": {
      "users": [
        {
          "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
          "email": "trainer@flowfits.test",
          "full_name": "Coach Naufal",
          "role": "TRAINER",
          "avatar_url": null,
          "created_at": "2026-11-01T00:00:00.000Z"
        }
      ]
    }
  }
  ```

#### 2. Ambil Detail User Berdasarkan ID
- **Method / Endpoint:** `GET /api/v1/users/:id`
- **Auth:** Bearer Token (User yang bersangkutan atau TRAINER)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "User berhasil diambil",
    "data": {
      "user": {
        "id": "bima-uuid-1234",
        "email": "bima@flowfits.test",
        "full_name": "Bima Sakti",
        "role": "CLIENT",
        "avatar_url": null,
        "created_at": "2026-11-01T00:00:00.000Z"
      }
    }
  }
  ```

#### 3. Perbarui Profil User
- **Method / Endpoint:** `PUT /api/v1/users/:id`
- **Auth:** Bearer Token (User yang bersangkutan atau TRAINER)
- **Request Body (Minimal salah satu field):**
  ```json
  {
    "fullName": "Bima Sakti Updated",
    "avatarUrl": "https://example.com/avatar.jpg",
    "fcmToken": "fcm_device_token_xyz"
  }
  ```
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "User berhasil diperbarui",
    "data": {
      "user": {
        "id": "bima-uuid-1234",
        "email": "bima@flowfits.test",
        "full_name": "Bima Sakti Updated",
        "role": "CLIENT",
        "avatar_url": "https://example.com/avatar.jpg"
      }
    }
  }
  ```

#### 4. Hapus User
- **Method / Endpoint:** `DELETE /api/v1/users/:id`
- **Auth:** Bearer Token (**Hanya TRAINER**, tidak boleh menghapus akun sendiri)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "User berhasil dihapus",
    "data": null
  }
  ```

---

### 4.3 Profil Kesehatan (`/api/v1/health-profile`)

#### 1. Ambil Profil Kesehatan
- **Method / Endpoint:** `GET /api/v1/health-profile?userId=<UUID>`
- **Auth:** Bearer Token (Pemilik profil atau TRAINER yang membimbing)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Health profile berhasil diambil",
    "data": {
      "healthProfile": {
        "id": "hp-uuid-1234",
        "user_id": "bima-uuid-1234",
        "current_weight": 78.50,
        "height": 172.00,
        "goal": "MUSCLE_GAIN",
        "injuries": [],
        "allergies": [],
        "created_at": "2026-11-01T00:00:00.000Z",
        "updated_at": "2026-11-01T00:00:00.000Z"
      }
    }
  }
  ```

#### 2. Buat / Perbarui Profil Kesehatan (Upsert)
- **Method / Endpoint:** `POST /api/v1/health-profile` (Create) atau `PUT /api/v1/health-profile` (Upsert)
- **Auth:** Bearer Token (Pemilik profil atau TRAINER yang membimbing)
- **Request Body:**
  ```json
  {
    "userId": "bima-uuid-1234",
    "currentWeight": 79.0,
    "height": 172.0,
    "goal": "MUSCLE_GAIN",
    "injuries": ["Cedera pergelangan tangan kiri"],
    "allergies": ["Kacang"]
  }
  ```
- **Response Sukses (200 / 201):**
  ```json
  {
    "status": "success",
    "message": "Health profile berhasil diperbarui",
    "data": {
      "healthProfile": {
        "id": "hp-uuid-1234",
        "user_id": "bima-uuid-1234",
        "current_weight": 79.0,
        "height": 172.0,
        "goal": "MUSCLE_GAIN",
        "injuries": "[\"Cedera pergelangan tangan kiri\"]",
        "allergies": "[\"Kacang\"]"
      }
    }
  }
  ```

---

### 4.4 Relasi Trainer - Klien (`/api/v1/trainer/clients`)

#### 1. Ambil Daftar Klien Trainer
- **Method / Endpoint:** `GET /api/v1/trainer/clients`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Daftar klien trainer berhasil diambil",
    "data": {
      "clients": [
        {
          "id": "bima-uuid",
          "relation_id": "relasi-uuid-1",
          "trainer_id": "trainer-uuid",
          "client_id": "bima-uuid",
          "is_active": 1,
          "client_name": "Bima Sakti",
          "client_email": "bima@flowfits.test",
          "client_avatar": null,
          "stats": {
            "daysTracked": 7,
            "completionRate": 82,
            "status": "green" // "green" (>=80%), "yellow" (>=50%), "red" (<50%)
          }
        }
      ]
    }
  }
  ```

#### 2. Tambah Klien ke Trainer
- **Method / Endpoint:** `POST /api/v1/trainer/clients`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "clientId": "client-uuid-baru"
  }
  ```
- **Response Sukses (201 Created):**
  ```json
  {
    "status": "success",
    "message": "Klien berhasil ditambahkan",
    "data": {
      "relation": {
        "id": "client-uuid-baru",
        "relation_id": "relasi-uuid-baru",
        "trainer_id": "trainer-uuid",
        "client_id": "client-uuid-baru",
        "is_active": true
      }
    }
  }
  ```

#### 3. Lepas Hubungan Klien dari Trainer
- **Method / Endpoint:** `DELETE /api/v1/trainer/clients/:clientId`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Klien berhasil dihapus dari trainer",
    "data": null
  }
  ```

---

### 4.5 Weekly Plans (`/api/v1/weekly-plans`)

#### 1. Ambil Daftar Weekly Plans
- **Method / Endpoint:** `GET /api/v1/weekly-plans?clientId=<UUID>&limit=10`
- **Auth:** Bearer Token
  - Klien: Hanya dapat melihat plan miliknya sendiri.
  - Trainer: Melihat plan dari klien binaannya atau seluruh klien yang diasuh.
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Weekly plans berhasil diambil",
    "data": {
      "weeklyPlans": [
        {
          "id": "wp-uuid-1234",
          "client_id": "bima-uuid",
          "trainer_id": "trainer-uuid",
          "week_number": 1,
          "start_date": "2026-10-26",
          "end_date": "2026-11-01",
          "status": "APPROVED", // "DRAFT" | "APPROVED" | "OVERRIDDEN"
          "ai_raw_response": null,
          "eval_message": null,
          "is_read_by_client": 0,
          "workoutPlans": [ ... ],
          "mealPlans": [ ... ]
        }
      ]
    }
  }
  ```

#### 2. Buat Weekly Plan Baru
- **Method / Endpoint:** `POST /api/v1/weekly-plans`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "clientId": "bima-uuid",
    "weekNumber": 2,
    "startDate": "2026-11-02",
    "endDate": "2026-11-08",
    "status": "DRAFT",
    "evalMessage": "Fokus pada progres overload bench press",
    "workoutPlans": [],
    "mealPlans": []
  }
  ```
- **Response Sukses (201 Created):**
  ```json
  {
    "status": "success",
    "message": "Weekly plan berhasil dibuat",
    "data": {
      "weeklyPlan": {
        "id": "wp-uuid-baru",
        "client_id": "bima-uuid",
        "trainer_id": "trainer-uuid",
        "week_number": 2,
        "start_date": "2026-11-02",
        "end_date": "2026-11-08",
        "status": "DRAFT"
      }
    }
  }
  ```

#### 3. Ambil Detail Weekly Plan
- **Method / Endpoint:** `GET /api/v1/weekly-plans/:id`
- **Auth:** Bearer Token (Pemilik plan atau TRAINER yang membimbing)
- **Response Sukses (200 OK):** Mengembalikan objek lengkap dengan relasi `workoutPlans` (beserta `items`) dan `mealPlans` (beserta `items`).

#### 4. Approve Weekly Plan (AI Plan Reviewer)
- **Method / Endpoint:** `PATCH /api/v1/weekly-plans/:id/approve`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Weekly plan berhasil di-approve",
    "data": {
      "weeklyPlan": {
        "id": "wp-uuid-1234",
        "status": "APPROVED"
      }
    }
  }
  ```

#### 5. Override Weekly Plan
- **Method / Endpoint:** `PUT /api/v1/weekly-plans/:id/override`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "evalMessage": "Catatan modifikasi dari trainer"
  }
  ```
- **Response Sukses (200 OK):** Mengembalikan plan dengan status `OVERRIDDEN`.

---

### 4.6 Workout Plans & Workout Items

#### 1. Ambil Workout Plans per Weekly Plan
- **Method / Endpoint:** `GET /api/v1/workout-plans?weeklyPlanId=<UUID>`
- **Auth:** Bearer Token

#### 2. Buat Workout Plan Harian
- **Method / Endpoint:** `POST /api/v1/workout-plans`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "weeklyPlanId": "wp-uuid-1234",
    "day": "MONDAY", // "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY"
    "title": "Day 1 - Upper Body Push"
  }
  ```

#### 3. Update Workout Items dalam Workout Plan (Batch Update)
- **Method / Endpoint:** `PUT /api/v1/workout-plans/:id/items`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "items": [
      {
        "exerciseName": "Bench Press",
        "sets": 4,
        "reps": 8,
        "recommendedWeight": 60.0,
        "notes": "RPE 8"
      },
      {
        "exerciseName": "Incline Dumbbell Press",
        "sets": 3,
        "reps": 10,
        "recommendedWeight": 20.0
      }
    ]
  }
  ```

#### 4. Tambah Single Workout Item
- **Method / Endpoint:** `POST /api/v1/workout-items`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "workoutPlanId": "workout-plan-uuid",
    "exerciseName": "Overhead Press",
    "sets": 3,
    "reps": 10,
    "recommendedWeight": 35.0,
    "notes": "Tahan di posisi atas 1 detik"
  }
  ```

#### 5. Hapus Workout Item
- **Method / Endpoint:** `DELETE /api/v1/workout-items/:id`
- **Auth:** Bearer Token (**Hanya TRAINER**)

---

### 4.7 Meal Plans & Meal Items

#### 1. Ambil Meal Plans per Weekly Plan
- **Method / Endpoint:** `GET /api/v1/meal-plans?weeklyPlanId=<UUID>`
- **Auth:** Bearer Token

#### 2. Buat Meal Plan Harian
- **Method / Endpoint:** `POST /api/v1/meal-plans`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "weeklyPlanId": "wp-uuid-1234",
    "day": "MONDAY",
    "targetCalories": 2200,
    "targetProtein": 150,
    "targetCarbs": 250,
    "targetFats": 70
  }
  ```

#### 3. Update Meal Items dalam Meal Plan (Batch Update)
- **Method / Endpoint:** `PUT /api/v1/meal-plans/:id/items`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "items": [
      {
        "mealCategory": "BREAKFAST", // "BREAKFAST" | "LUNCH" | "DINNER" | "SNACK"
        "foodName": "Oatmeal + Whey",
        "portionDescription": "80gr oat",
        "calories": 450
      }
    ]
  }
  ```

#### 4. Tambah Single Meal Item
- **Method / Endpoint:** `POST /api/v1/meal-items`
- **Auth:** Bearer Token (**Hanya TRAINER**)
- **Request Body:**
  ```json
  {
    "mealPlanId": "meal-plan-uuid",
    "mealCategory": "LUNCH",
    "foodName": "Dada Ayam + Nasi Merah",
    "portionDescription": "200gr ayam + 150gr nasi",
    "calories": 650
  }
  ```

#### 5. Hapus Meal Item
- **Method / Endpoint:** `DELETE /api/v1/meal-items/:id`
- **Auth:** Bearer Token (**Hanya TRAINER**)

---

### 4.8 Daily Logs & Tracking (`/api/v1/daily-logs`)

#### 1. Ambil Daily Logs (Filter Tanggal atau Rentang Hari)
- **Method / Endpoint:**
  - Per Tanggal: `GET /api/v1/daily-logs?clientId=<UUID>&date=YYYY-MM-DD`
  - Per Rentang: `GET /api/v1/daily-logs?clientId=<UUID>&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD`
  - N Hari Terakhir: `GET /api/v1/daily-logs?clientId=<UUID>&days=7`
- **Auth:** Bearer Token (Klien bersangkutan atau TRAINER)
- **Response Sukses (Single Date - 200 OK):**
  ```json
  {
    "status": "success",
    "message": "Daily log berhasil diambil",
    "data": {
      "dailyLog": {
        "id": "dl-uuid-1234",
        "client_id": "bima-uuid",
        "log_date": "2026-11-01",
        "logged_weight": 78.50,
        "step_count": 8450,
        "notes": null,
        "workoutProgress": {
          "total": 3,
          "completed": 2,
          "percentage": 67
        },
        "mealProgress": {
          "total": 3,
          "completed": 3,
          "percentage": 100
        },
        "workoutLogs": [
          {
            "id": "dwl-uuid-1",
            "daily_log_id": "dl-uuid-1234",
            "workout_item_id": "wi-uuid-1",
            "is_completed": 1,
            "completed_at": "2026-11-01T07:30:00.000Z"
          }
        ],
        "mealLogs": [
          {
            "id": "dml-uuid-1",
            "daily_log_id": "dl-uuid-1234",
            "meal_item_id": "mi-uuid-1",
            "is_completed": 1,
            "completed_at": "2026-11-01T08:00:00.000Z"
          }
        ]
      }
    }
  }
  ```

#### 2. Simpan / Perbarui Log Harian Dasar (Upsert)
- **Method / Endpoint:** `POST /api/v1/daily-logs`
- **Auth:** Bearer Token
- **Request Body:**
  ```json
  {
    "clientId": "bima-uuid",
    "logDate": "2026-11-01",
    "loggedWeight": 78.4,
    "stepCount": 9200,
    "notes": "Latihan pagi terasa ringan"
  }
  ```
- **Response Sukses (201 Created):** Mengembalikan objek `dailyLog` yang telah di-upsert beserta relasi progresnya.

#### 3. Checklist Item Latihan (Toggle Workout Log)
- **Method / Endpoint:** `POST /api/v1/daily-logs/workout`
- **Auth:** Bearer Token
- **Request Headers:**
  - `Idempotency-Key` (Opsional/Direkomendasikan dari mobile sync queue)
- **Request Body:**
  ```json
  {
    "dailyLogId": "dl-uuid-1234",
    "workoutItemId": "wi-uuid-1",
    "isCompleted": true
  }
  ```
- **Response Sukses (201 Created):**
  ```json
  {
    "status": "success",
    "message": "Workout log berhasil dicatat",
    "data": {
      "log": {
        "id": "dwl-uuid-1",
        "daily_log_id": "dl-uuid-1234",
        "workout_item_id": "wi-uuid-1",
        "is_completed": true,
        "completed_at": "2026-11-01T08:15:00.000Z"
      }
    }
  }
  ```

#### 4. Checklist Item Menu Makan (Toggle Meal Log)
- **Method / Endpoint:** `POST /api/v1/daily-logs/meal`
- **Auth:** Bearer Token
- **Request Headers:**
  - `Idempotency-Key` (Opsional/Direkomendasikan dari mobile sync queue)
- **Request Body:**
  ```json
  {
    "dailyLogId": "dl-uuid-1234",
    "mealItemId": "mi-uuid-1",
    "isCompleted": true
  }
  ```
- **Response Sukses (201 Created):**
  ```json
  {
    "status": "success",
    "message": "Meal log berhasil dicatat",
    "data": {
      "log": {
        "id": "dml-uuid-1",
        "daily_log_id": "dl-uuid-1234",
        "meal_item_id": "mi-uuid-1",
        "is_completed": true,
        "completed_at": "2026-11-01T08:30:00.000Z"
      }
    }
  }
  ```

#### 5. Ambil Progres Workout & Meal
- **Workout:** `GET /api/v1/daily-logs/:id/workout-progress`
- **Meal:** `GET /api/v1/daily-logs/:id/meal-progress`
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Progress workout berhasil diambil",
    "data": {
      "progress": {
        "total": 3,
        "completed": 2,
        "percentage": 67,
        "items": [ ... ]
      }
    }
  }
  ```

---

### 4.9 Statistik & Tren Klien (`/api/v1/clients/:clientId/stats`)

- **Method / Endpoint:** `GET /api/v1/clients/:clientId/stats?days=30`
- **Auth:** Bearer Token (Klien bersangkutan atau TRAINER)
- **Response Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Stats klien berhasil diambil",
    "data": {
      "stats": {
        "weightHistory": [
          { "date": "2026-10-26", "weight": 78.10 },
          { "date": "2026-10-27", "weight": 78.25 },
          { "date": "2026-11-01", "weight": 78.50 }
        ],
        "stepHistory": [
          { "date": "2026-10-26", "step_count": 6200 },
          { "date": "2026-11-01", "step_count": 8450 }
        ],
        "totalSteps": 51200,
        "avgSteps": 7314,
        "daysTracked": 7
      }
    }
  }
  ```

---

### 4.10 Draft Spesifikasi Endpoint Agregat P1 (`/api/v1/today`)

> [!NOTE]
> Endpoint ini dirancang untuk mempermudah layar beranda Mobile (Today Tab) dalam 1 panggilan jaringan.
> **Fallback bila endpoint belum diimplementasikan di backend:** Mobile dapat memanggil 3 endpoint secara berurutan:
> 1. `GET /api/v1/daily-logs?clientId=:id&date=:today`
> 2. `GET /api/v1/weekly-plans?clientId=:id` (ambil plan aktif hari ini)
> 3. `GET /api/v1/health-profile?userId=:id`

- **Method / Endpoint:** `GET /api/v1/today?clientId=<UUID>&date=<YYYY-MM-DD>`
- **Auth:** Bearer Token
- **Target Respon Sukses (200 OK):**
  ```json
  {
    "status": "success",
    "message": "Data today berhasil diambil",
    "data": {
      "date": "2026-11-01",
      "user": {
        "id": "bima-uuid",
        "fullName": "Bima Sakti"
      },
      "dailyLog": {
        "id": "dl-uuid-1234",
        "loggedWeight": 78.50,
        "stepCount": 8450
      },
      "workout": {
        "planId": "workout-plan-uuid",
        "title": "Day 7 - Active Recovery",
        "total": 3,
        "completed": 2,
        "items": [ ... ]
      },
      "meal": {
        "planId": "meal-plan-uuid",
        "targetCalories": 2200,
        "total": 3,
        "completed": 3,
        "items": [ ... ]
      },
      "weeklySummary": {
        "weekNumber": 1,
        "status": "APPROVED",
        "evalMessage": null
      }
    }
  }
  ```

---

## 5. Ringkasan Kode Status HTTP (Error Matrix)

| Kode HTTP | Status Response | Kapan Terjadi | Solusi di Sisi Client |
|---|---|---|---|
| **200 OK** | `success` | Request query/update berhasil diproses | Baca objek di `data` |
| **201 Created** | `success` | Pembuatan data baru berhasil (`POST`) | Ambil id resource baru dari `data` |
| **400 Bad Request** | `fail` | Validasi gagal, input wajib kurang, atau email duplikat | Tampilkan pesan `message` ke formulir user |
| **401 Unauthorized** | `fail` | Header Authorization kosong, format salah, atau token expired | Hapus token lokal & arahkan pengguna ke login |
| **403 Forbidden** | `fail` | Mencoba akses data milik klien lain atau CORS diblokir | Cegah aksi di UI / tampilkan error "Akses Ditolak" |
| **404 Not Found** | `fail` | Data atau URL rute tidak ditemukan di database/server | Tampilkan tampilan Empty State / Not Found |
| **429 Too Many Requests** | `fail` | Terkena limit login (>10 gagal) atau general limit | Tampilkan countdown / minta user menunggu beberapa saat |
| **500 Internal Error** | `error` | Database tidak tersambung atau unhandled exception | Tampilkan toast error umum "Terjadi kesalahan server" |



---

## 6. Spesifikasi Fitur Lanjutan: OTP, Custom Meals, Makro & Trainer Invites

### 6.1 OTP & Reset Password via Better Auth

#### `POST /api/v1/auth/otp/send`
- **Auth:** Publik
- **Body:** `{ "email": "user@flowfits.test", "type": "forget-password" }`
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Kode OTP berhasil dikirim",
    "data": { "email": "user@flowfits.test", "expiresIn": 600, "debugOtp": "123456" }
  }
  ```

#### `POST /api/v1/auth/otp/verify`
- **Auth:** Publik
- **Body:** `{ "email": "user@flowfits.test", "otp": "123456", "type": "forget-password" }`
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Kode OTP valid",
    "data": { "valid": true }
  }
  ```

#### `POST /api/v1/auth/reset-password`
- **Auth:** Publik
- **Body:** `{ "email": "user@flowfits.test", "otp": "123456", "newPassword": "newPassword123" }`
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Password berhasil direset",
    "data": { "message": "Password berhasil direset" }
  }
  ```

### 6.2 Custom Meals & Makro Tracking

#### `POST /api/v1/custom-meals`
- **Auth:** Bearer Token (Trainer atau Klien pemilik)
- **Body:**
  ```json
  {
    "clientId": "uuid-client",
    "date": "2026-11-04",
    "mealCategory": "SNACK",
    "foodName": "Whey Protein Shake",
    "portionDescription": "1 Scoop 30g",
    "calories": 140,
    "protein": 27,
    "carbs": 3,
    "fats": 2
  }
  ```
- **Response 201 Created:**
  ```json
  {
    "status": "success",
    "message": "Custom meal berhasil dicatat",
    "data": { "customMeal": { "id": "uuid-custom-meal", ... } }
  }
  ```

#### `GET /api/v1/custom-meals?clientId=&date=`
- **Auth:** Bearer Token
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Daftar custom meals berhasil diambil",
    "data": { "customMeals": [ ... ] }
  }
  ```

#### `DELETE /api/v1/custom-meals/:id`
- **Auth:** Bearer Token (Klien pemilik atau trainernya)
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Custom meal berhasil dihapus",
    "data": null
  }
  ```

### 6.3 Trainer Invites

#### `POST /api/v1/trainer/invites`
- **Auth:** Bearer Token (TRAINER only)
- **Body:** `{ "clientEmail": "calon_klien@flowfits.test" }`
- **Response 201 Created:**
  ```json
  {
    "status": "success",
    "message": "Undangan berhasil dibuat",
    "data": {
      "invite": {
        "id": "uuid-invite",
        "trainer_id": "uuid-trainer",
        "client_email": "calon_klien@flowfits.test",
        "invite_code": "FLOW-ABCD1234",
        "status": "PENDING",
        "expires_at": "..."
      },
      "autoLinked": false
    }
  }
  ```

#### `GET /api/v1/trainer/invites`
- **Auth:** Bearer Token (TRAINER only)
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Daftar undangan berhasil diambil",
    "data": { "invites": [ ... ] }
  }
  ```

#### `POST /api/v1/invites/accept`
- **Auth:** Bearer Token (Klien)
- **Body:** `{ "inviteCode": "FLOW-ABCD1234" }`
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Undangan berhasil diterima. Anda telah terhubung dengan trainer.",
    "data": {
      "message": "Undangan berhasil diterima. Anda telah terhubung dengan trainer.",
      "relation": {
        "id": "client-uuid",
        "relation_id": "relasi-uuid",
        "trainer_id": "trainer-uuid",
        "client_id": "client-uuid",
        "is_active": true
      }
    }
  }
  ```

---

## 7. AI Weekly Plan, Target Langkah & Laporan Mingguan

### 7.1 Aturan Visibilitas Klien

Client hanya boleh melihat weekly plan (beserta workout/meal item di dalamnya)
jika:

```sql
status IN ('APPROVED', 'OVERRIDDEN')
AND published_at IS NOT NULL
AND published_at <= NOW()
```

Plan `DRAFT` dan `SCHEDULED` hanya bisa diakses trainer. `GET /today` juga
memakai filter yang sama, sehingga item plan yang belum publish tidak bocor.

### 7.2 Status Review

| `review_state` | Arti |
|---|---|
| `PENDING_REVIEW` | plan manual/AI menunggu trainer |
| `SCHEDULED` | sudah dijadwalkan publish Senin 06:00 |
| `AUTO_WEEK1` | week 1 langsung publish setelah validasi |
| `AI_PUBLISHED_PENDING_EDIT` | AI publish Senin 06:00, trainer masih boleh edit |
| `TRAINER_APPROVED` | trainer approve sebelum/sesudah publish |
| `TRAINER_EDITED` | trainer mengedit plan yang sudah publish |
| `LOCKED` | batas edit Senin 23:59 sudah lewat |

### 7.3 `POST /api/v1/ai/weekly-plans/generate`

- **Auth:** Bearer Token (TRAINER only)
- **Body:**
  ```json
  {
    "clientId": "uuid-client",
    "weekStart": "2026-11-23",
    "weekNumber": 2,
    "notes": "Hindari lompatan karena cedera lutut",
    "publishMode": "auto"
  }
  ```
- `weekStart` opsional (default Senin berikutnya), harus hari Senin setelah
  dinormalisasi.
- `publishMode`: `auto` (default), `schedule`, atau `now`.
  - Week 1 **selalu** auto-publish setelah validasi.
  - Week 2+ mengikuti `publish_at` Senin 06:00 kecuali `publishMode = now`.
- **Response 201 Created:**
  ```json
  {
    "status": "success",
    "message": "Weekly plan AI berhasil dibuat",
    "data": {
      "jobId": "uuid-job",
      "autoPublished": false,
      "weekNumber": 2,
      "weekStart": "2026-11-23",
      "plan": {
        "id": "uuid-plan",
        "status": "DRAFT",
        "review_state": "SCHEDULED",
        "publish_at": "2026-11-23 06:00:00",
        "edit_locked_at": "2026-11-23 23:59:59",
        "current_version": 1,
        "published_version": 0,
        "workoutPlans": [ ... ],
        "mealPlans": [ ... ]
      },
      "stepTargets": [
        {
          "targetDate": "2026-11-23",
          "targetSteps": 9500,
          "source": "RULE",
          "reason": "BMI 26.4 (OVERWEIGHT), goal WEIGHT_LOSS, ..."
        }
      ]
    }
  }
  ```
- **Error penting:**
  - `409` — plan untuk `weekStart` tersebut sudah ada.
  - `422` — output AI tidak valid (ID katalog, alergi, hari, kalori, dll).
  - `503` — `OPENAI_API_KEY` atau `OPENAI_MODEL` belum diisi.

### 7.3b `POST /api/v1/ai/onboarding/first-plan`

- **Auth:** Bearer Token (CLIENT only)
- **Body:** tidak ada
- **Fungsi:** membuat weekly plan pertama tanpa trainer, langsung publish
  (`AUTO_WEEK1`).
- **Idempotensi:** kalau plan sudah ada, mengembalikan plan tersebut dengan
  `existing: true`.
- **Lock:** request bersamaan untuk client yang sama akan menunggu request
  pertama. Request kedua mengembalikan plan yang sama, bukan membuat plan baru.
- **Mobile:** otomatis memanggil endpoint ini kalau client **tidak punya
  trainer** dan belum punya plan. Ada cooldown 2 menit untuk mencegah retry
  berulang; tombol **Coba Lagi** bypass cooldown.
- **Response 201/200:** `{ "plan": { ... }, "existing": false|true }`

### 7.4 `GET /api/v1/ai/status`

- **Auth:** Bearer Token (TRAINER only)
- **Response 200 OK:** `{ "provider": "openai", "configured": true, "model": "..." }`

### 7.5 Publish, Lock, Versi & Laporan

| Method | Endpoint | Keterangan |
|---|---|---|
| `POST` | `/api/v1/weekly-plans/:id/publish` | publish sekarang |
| `POST` | `/api/v1/weekly-plans/:id/lock` | kunci edit sekarang |
| `GET` | `/api/v1/weekly-plans/:id/versions` | snapshot versi plan |
| `GET` | `/api/v1/weekly-plans/:id/reports` | laporan plan |
| `GET` | `/api/v1/weekly-reports?clientId=<UUID>&limit=12` | riwayat laporan klien |
| `POST` | `/api/v1/weekly-reports/generate` | body `{ "weeklyPlanId": "uuid" }` |

Laporan mingguan:

```json
{
  "weekNumber": 1,
  "periodStart": "2026-11-23",
  "periodEnd": "2026-11-29",
  "workoutTotal": 15,
  "workoutCompleted": 12,
  "workoutPercentage": 80,
  "mealTotal": 28,
  "mealCompleted": 21,
  "mealPercentage": 75,
  "stepTotal": 52000,
  "stepTargetTotal": 63000,
  "stepPercentage": 82.54,
  "stepIsScored": false,
  "complianceScore": 78,
  "scoreWeights": { "workoutWeight": 0.6, "mealWeight": 0.4 },
  "isProvisional": false
}
```

Rumus skor:

```text
compliance = 0.6 * workout_percentage + 0.4 * meal_percentage
```

Kalau salah satu komponen tidak punya item, komponen itu diabaikan. Kalau
keduanya kosong, `complianceScore = null`. Langkah **tidak pernah** masuk skor.

### 7.6 Target Langkah Harian

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/api/v1/daily-step-targets?clientId=<UUID>` | target hari ini |
| `GET` | `/api/v1/daily-step-targets?clientId=<UUID>&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` | rentang |
| `PUT` | `/api/v1/daily-step-targets` | override trainer |

Body override:

```json
{
  "clientId": "uuid-client",
  "targetDate": "2026-11-24",
  "targetSteps": 10000,
  "reason": "Klien sedang program jalan kaki"
}
```

Target dihitung deterministik dari BMI, goal, activity level, dan tipe hari
workout (rest/strength/cardio/mobility), dibulatkan ke 500 langkah terdekat
dalam rentang 4.000–15.000. Tanggal lampau bersifat immutable.

`GET /today` menambahkan field berikut:

```json
{
  "stepTarget": 9500,
  "stepPercentage": 63,
  "stepScored": false,
  "stepTargetSource": "RULE",
  "stepTargetReason": "BMI 26.4 (OVERWEIGHT), goal WEIGHT_LOSS, ..."
}
```

### 7.7 Edit Setelah Publish

- Item workout/meal lama di-soft archive (`is_active = false`, `archived_at`),
  bukan dihapus, sehingga `daily_workout_logs` / `daily_meal_logs` tetap ada.
- Setiap edit menaikkan `current_version` dan menyimpan snapshot di
  `weekly_plan_versions`.
- Hari yang sudah lewat atau sudah punya log user tidak bisa diubah (`409`).
- Plan yang sudah `LOCKED` tidak bisa diedit (`409`).
- `DELETE /weekly-plans/:id`, `DELETE /workout-plans/:id`, dan
  `DELETE /meal-plans/:id` menolak plan yang sudah publish (`409`); gunakan
  revisi, bukan hapus.

### 7.8 Katalog Makanan & Latihan

Dua endpoint baca-saja untuk kebutuhan web dan mobile. Keduanya memakai data
hasil normalisasi (`foods` dan `exercises`) dan tidak mengubah data.

#### `GET /api/v1/foods`

- **Query:** `q`, `menuType` (`INDONESIA`/`INTERNATIONAL`), `limit`, `offset`, `grams`
- **Response:** `{ foods: [...], pagination }` — setiap item berisi `per100g`,
  `defaultPortion`, dan `portionPresets` (URT).

#### `GET /api/v1/exercises`

- **Auth:** Bearer Token
- **Query:** `q`, `bodyPart`, `equipment`, `level`
  (`Beginner`/`Intermediate`/`Expert`), `exerciseType`, `limit`, `offset`
- **Response 200 OK:**
  ```json
  {
    "status": "success",
    "message": "Daftar exercise berhasil diambil",
    "data": {
      "exercises": [
        {
          "exerciseId": "EX-0001",
          "exerciseName": "1.5-rep push-up",
          "bodyPart": "Chest",
          "equipment": "Bodyweight",
          "level": "Intermediate",
          "exerciseType": "Strength",
          "description": "..."
        }
      ],
      "filters": {
        "bodyParts": ["Abdominals", "Chest"],
        "equipment": ["Barbell", "Bodyweight"],
        "levels": ["Beginner", "Intermediate", "Expert"],
        "exerciseTypes": ["Cardio", "Strength"]
      },
      "pagination": { "total": 2874, "limit": 30, "offset": 0 }
    }
  }
  ```

#### `GET /api/v1/exercises/:exerciseId`

Mengembalikan satu item pada field `exercise`. `404` jika ID tidak ada.


### 7.8 Jadwal Hari Latihan

`PUT /api/v1/client-preferences` menerima:

```json
{
  "workoutFrequency": "3 Hari / Minggu",
  "workoutDays": ["MONDAY", "WEDNESDAY", "FRIDAY"]
}
```

Aturan validasi:

- `workoutDays`: 2–6 hari, unik, valid `MONDAY`–`SUNDAY`.
- Angka pada `workoutFrequency` harus sama dengan panjang `workoutDays`.
- Client hanya boleh mengubah jadwal 1x per 7 hari (`429`).
- Trainer tidak boleh mengubah `workoutDays` (`403`).
- Menyimpan jadwal yang sama tidak dianggap perubahan.

`GET /api/v1/client-preferences` mengembalikan tambahan:

```json
{
  "workoutDays": ["MONDAY", "THURSDAY"],
  "scheduleUpdatedAt": "2026-11-23 10:00:00",
  "scheduleNextEditAt": "2026-11-30 10:00:00",
  "scheduleEditAllowed": false,
  "appliesToWeekStart": "2026-11-30"
}
```

`workoutDays` dipakai AI sebagai batas hari workout. Hari di luar daftar wajib
`title: "Rest"` dan `items: []`. `PlanValidator` menolak plan yang melanggar.

Trainer tidak bisa menambah/mengubah workout item di hari rest (`409`), tetapi
meal item tetap boleh diedit di hari rest.

### 7.9 Policy Kalori Meal Plan (BMR + TDEE + BMI)

Target kalori harian **bukan** output AI. Angka dihitung server dari health
profile:

```text
BMR = 10 × berat(kg) + 6.25 × tinggi(cm) − 5 × umur + offset gender
TDEE = BMR × multiplier aktivitas
target = TDEE + delta policy
```

Delta policy:

| BMI | Kategori | Policy |
|---|---|---|
| < 17.0 | UNDERWEIGHT_SEVERE | surplus 25% TDEE (cap +500) |
| 17.0–18.4 | UNDERWEIGHT | surplus 20% TDEE (cap +500) |
| 18.5–24.9 | NORMAL | delta goal lama (−500 / −200 / 0 / +300 / +200) |
| 25.0–29.9 | OVERWEIGHT | WL −15%, recomp −10%, maintenance −5%, muscle/endurance 0% |
| 30.0–34.9 | OBESE_I | WL −20%, recomp −15%, maintenance −15%, muscle/endurance −10% |
| ≥ 35.0 | OBESE_II | WL −25%, recomp −20%, maintenance −20%, muscle/endurance −15% |

Pengaman:

- Total delta dibatasi `[-900, +500]` kkal.
- Floor: 1200 kkal (female), 1400 kkal (male/other).
- Underweight + goal `WEIGHT_LOSS`/`RECOMPOSITION` di-override menjadi surplus
  (`safetyOverride = true`).
- BMI tidak tersedia → fallback ke delta goal.
- BMI dihitung ulang dari berat/tinggi terbaru.

`ai_meta.nutritionTargets` menyimpan audit:

```json
{
  "bmi": 32.1,
  "bmiCategory": "OBESE",
  "bmiTier": "OBESE_I",
  "goal": "MUSCLE_GAIN",
  "goalDelta": 300,
  "bmiPolicyDelta": -224,
  "finalDelta": -224,
  "safetyOverride": false,
  "calories": 2020,
  "reason": "BMI 32.9 (OBESE_I), goal MUSCLE_GAIN -> defisit 10% TDEE",
  "policyVersion": "v2-bmi",
  "tdeeSource": "BMR_ACTIVITY"
}
```

AI hanya menentukan makanan dan `portion_g`. `PlanValidator` memakai target
server, menolak total kalori di luar ±10%, dan melakukan auto-scale porsi bila
total terlalu kecil/besar.

### 7.10 Evaluasi Mingguan Human

Setiap `weekly_reports` memiliki:

- `summaryText` — ringkasan deterministik dari metrik (workout %, meal %,
  langkah, berat). Selalu tersedia.
- `aiEvaluation` — evaluasi AI yang dibuat **setelah report final** oleh
  scheduler, disimpan di `report_json.aiEvaluation`.
- `isProvisional` — kalau `true`, UI menampilkan badge **Sementara** dan
  menunda AI evaluation sampai report final.

`scheduler` memproses maksimal `AI_EVALUATION_BATCH_SIZE` report per tick
(default 3). Kalau AI gagal, `report_json.aiEvaluationStatus = FAILED` dan
`summaryText` tetap tampil sebagai fallback.

`GET /today` menyertakan report terbaru di:

```json
{
  "weeklySummary": {
    "id": "uuid-plan",
    "weekNumber": 1,
    "evalMessage": "catatan plan/trainer",
    "report": {
      "summaryText": "Minggu ini kamu menyelesaikan 80% latihan dan 70% meal plan...",
      "aiEvaluation": "Kerja bagus! Minggu depan fokus ke makan malam...",
      "workoutPercentage": 80,
      "mealPercentage": 70,
      "stepPercentage": 83.3,
      "complianceScore": 76,
      "weightDelta": -0.4,
      "isProvisional": false
    }
  }
}
```
