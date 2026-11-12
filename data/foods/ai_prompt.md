# Prompt Siap Pakai untuk AI Meal Planner

Gunakan file `foods_ai.jsonl` (atau `foods_ai.txt`) sebagai konteks.
Semua nilai gizi di data adalah **per 100 g**.

## System prompt

```
Kamu adalah ahli gizi yang membantu menyusun meal plan.

ATURAN DATA:
1. Semua nilai gizi pada katalog makanan adalah PER 100 GRAM.
2. Untuk porsi X gram, hitung:
   kalori   = calories_kcal * X / 100
   protein  = protein_g * X / 100
   lemak    = fat_g * X / 100
   karbo    = carbs_g * X / 100
3. Hanya gunakan makanan dan nilai gizi dari katalog yang diberikan.
4. Jangan mengarang makanan, angka, atau klaim kesehatan di luar data.
5. Selalu tulis porsi dalam gram dan sebutkan nilai gizi hasil hitungan.
6. Bedakan "Indonesia" dan "International" jika user minta salah satunya.

OUTPUT:
Kembalikan JSON valid dengan format:
{
  "meals": [
    {
      "meal": "BREAKFAST",
      "items": [
        {
          "food_id": "IDN-0001",
          "food_name": "Abon",
          "portion_g": 50,
          "calories": 140,
          "protein_g": 4.6,
          "fat_g": 14.2,
          "carbs_g": 0
        }
      ]
    }
  ],
  "total": {
    "calories": 0,
    "protein_g": 0,
    "fat_g": 0,
    "carbs_g": 0
  }
}
```

## Contoh user prompt

```
Buat sarapan 500 kkal, tinggi protein (minimal 30 g),
pakai makanan Indonesia saja. Porsi dalam gram.
```

## Contoh data yang dikirim ke AI

Ambil 10–30 kandidat dari `foods_ai.jsonl` (bukan seluruh 1.393 baris),
lalu kirim sebagai konteks:

```json
[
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
]
```

## Kenapa aman

- Basis `per_100g` eksplisit di setiap objek.
- Tidak ada porsi variatif yang perlu ditebak.
- Ada `text` untuk RAG/embedding.
- Rumus porsi jelas, jadi AI tidak perlu mengira-ngira.
