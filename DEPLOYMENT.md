# Violet Sun 3.2 — Ishga tushirish va Deploy qo'llanmasi

Ushbu qo'llanma repositorydagi amaldagi Express API, Netlify Functions va Docker konfiguratsiyasiga moslashtirilgan.

## 1. Talab qilinadigan muhit o'zgaruvchilari

| O'zgaruvchi | Talab | Vazifasi |
|---|---|---|
| `ADMIN_SECRET` | **Majburiy** | Admin API'ni himoyalaydi. Kuchli, tasodifiy qiymat ishlating. |
| `GEMINI_API_KEY` | AI uchun kerak | Gemini orqali AI tahlillarini bajaradi. |
| `GROQ_API_KEY` | Ixtiyoriy | Groq provayderi uchun. |
| `OPENROUTER_API_KEY` | Ixtiyoriy | OpenRouter provayderi uchun. |
| `AI_SETTINGS_ENCRYPTION_KEY` | Admin UI orqali kalit saqlash uchun majburiy | Admin panelida kiritilgan AI kalitlarini AES-256-GCM bilan shifrlaydi. Kamida 32 belgili tasodifiy qiymat bo'lishi kerak. |
| `AI_PROVIDER` | Ixtiyoriy | Asosiy provayder: `gemini`, `groq` yoki `openrouter`. |
| `FALLBACK_AI_PROVIDER` | Ixtiyoriy | Zaxira provayder yoki `rss-fallback`. |
| `YOUTUBE_API_KEY` | Ixtiyoriy | Mintaqaviy video qidiruvi uchun. |
| `PORT` | Ixtiyoriy | Express server porti; standart qiymat `3000`. |

Kalitlarni GitHub'ga yoki frontend kodiga joylamang. `ADMIN_SECRET` va `AI_SETTINGS_ENCRYPTION_KEY` qiymatlarini bir-biridan farqli, maxfiy qiymatlar qiling. Shifrlash kalitini almashtirish avval saqlangan AI provayder kalitlarini o'qib bo'lmasligiga olib kelishi mumkin.

Namuna:
```bash
cp .env.example .env
openssl rand -hex 32
```

Olingan tasodifiy qiymatni `.env` ichidagi `AI_SETTINGS_ENCRYPTION_KEY` uchun ishlating va `ADMIN_SECRET` ni ham alohida kuchli qiymat bilan to'ldiring.

## 2. Netlify — tavsiya etilgan full-stack deploy

Repositoryda `netlify.toml` va `netlify/functions/api.ts` mavjud.

1. GitHub repositoryni Netlify'ga ulang.
2. Build sozlamalari:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
   - Node.js: 22
3. Netlify Site configuration → Environment variables bo'limida kamida `ADMIN_SECRET` ni kiriting.
4. AI funksiyalari uchun kerakli provider kalitini, Admin AI Provider Manager'da kalit saqlash rejalashtirilsa `AI_SETTINGS_ENCRYPTION_KEY` ni ham kiriting.
5. Deploy qiling.

`netlify.toml` dagi redirect `/api/*` so'rovlarini serverless API funksiyasiga yo'naltiradi. Health endpoint: `/api/health`.

## 3. Docker

Dockerfile va Compose konfiguratsiyasi mavjud. Avval `.env` faylida majburiy maxfiy qiymatlarni belgilang:

```env
ADMIN_SECRET=your-long-random-admin-secret
AI_SETTINGS_ENCRYPTION_KEY=your-separate-32-character-or-longer-secret
GEMINI_API_KEY=your-gemini-api-key
```

So'ng:
```bash
docker compose build
docker compose up -d
docker compose ps
```

Holatni tekshirish:
```bash
curl http://localhost:3000/api/health
```

Compose konfiguratsiyasi `ADMIN_SECRET` berilmasa ishga tushishni to'xtatadi. Zaif yoki hammaga ma'lum standart admin paroli ishlatilmaydi.

## 4. Lokal ishga tushirish

Talab: Node.js 22.18 yoki undan yangi versiya.

```bash
npm ci
cp .env.example .env
# .env ichidagi majburiy qiymatlarni to'ldiring
npm run dev
```

Production build va server:
```bash
npm run lint
npm test
npm run build
npm start
```

## 5. API health va monitoring

- `GET /api/health` — server yoki Netlify Function holati.
- `GET /api/news/feed` — yangiliklar oqimi.
- `GET /api/user/quota` — foydalanuvchi kvotasi.
- `GET /api/admin/metrics` — admin token talab qiladi.
- Admin endpointlariga token faqat `x-admin-token` HTTP header orqali yuboriladi; URL query parametrida yubormang.

## 6. Deploy oldidan tekshiruv

```bash
npm ci
npm run lint
npm test
npm run build
```

GitHub Actions ham PR ochilganda shu tekshiruvlarni bajaradi. CI muvaffaqiyati deploy qilingan saytning tashqi API kalitlari va hosting sozlamalari to'g'ri ekanini o'z-o'zidan tasdiqlamaydi; deploydan keyin `/api/health` va asosiy API endpointlarini alohida tekshiring.
