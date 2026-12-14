# Violet Sun 3.2 — AI-Powered Global Intelligence Platform

Violet Sun is a multilingual global news and intelligence workspace. It combines a live news feed, AI-assisted research and article synthesis, saved reading workflows, and an optional personal-news MCP endpoint.

## Product capabilities

- **AI research and synthesis** — submit a topic or question and receive a structured analysis. The server supports Gemini, Groq, and OpenRouter, with configurable primary and fallback providers.
- **Live news feed** — aggregates RSS and Google News sources, supports category and language filters, and refreshes the feed periodically.
- **Intelligence workspace** — provides the compact AI search experience, feed and reading views, command-center panels, and article reader.
- **12 interface languages** — Uzbek, Kazakh, Kyrgyz, Tajik, Turkmen, Azerbaijani, Turkish, Arabic, Persian, English, Russian, and Korean.
- **Personal news via MCP** — the Streamable HTTP endpoint at `/api/mcp` exposes tools for a user's own AI client to retrieve and search news digests. The endpoint does not run a model on behalf of the MCP client.
- **Admin AI Provider Manager** — protected endpoints let an administrator configure providers, model IDs, and provider keys. Keys saved through the UI are encrypted server-side with AES-256-GCM.

The global map and regional monitoring UI were removed from the current main page. The backend still contains region data endpoints, but they should not be described as a visible map-based dashboard.

## Technology

- React 19, TypeScript, Vite 8, Tailwind CSS 4
- Express API for local and container deployments
- Netlify Functions adapter for serverless deployment
- Node.js 22.18 or newer
- Netlify Blobs for shared quota/cache/provider settings when deployed on Netlify

## Architecture

```text
React + Vite frontend
        |
        | /api/*
        v
Express API (server.ts)  OR  Netlify Function
        |
        +-- News feed and search services
        +-- AI provider manager (Gemini / Groq / OpenRouter)
        +-- Quota and shared cache services
        +-- Region data endpoints
        +-- Personal News MCP endpoint
```

## Quick start

### 1. Clone and install

```bash
git clone https://github.com/shoxruxmamurbekov/Humayro_3.2.git
cd Humayro_3.2
npm ci
```

### 2. Configure environment

```bash
cp .env.example .env
```

At minimum, set a strong `ADMIN_SECRET`. Configure at least one AI provider key to use AI synthesis. Set `AI_SETTINGS_ENCRYPTION_KEY` (32 characters or longer) if you plan to save provider keys through the Admin AI Provider Manager.

Generate a random encryption key with:

```bash
openssl rand -hex 32
```

Keep `AI_SETTINGS_ENCRYPTION_KEY` stable. Rotating it makes previously stored UI-managed provider keys unreadable. Never commit real secrets.

### 3. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Validate a production build

```bash
npm run lint
npm test
npm run build
npm start
```

## Deployment

### Netlify

Netlify is the recommended full-stack deployment target in this repository.

- Build command: `npm run build`
- Publish directory: `dist`
- Functions directory: `netlify/functions`
- Node.js: 22

Set `ADMIN_SECRET` in Netlify environment variables before deploying. Add at least one AI provider key for AI features. Add `AI_SETTINGS_ENCRYPTION_KEY` if provider keys will be saved from the admin UI. The `netlify.toml` redirect sends `/api/*` requests to the serverless function.

### Docker

Dockerfile and Compose configuration are included. Set `ADMIN_SECRET` in your `.env` file before running Compose; the Compose file intentionally refuses to use a built-in default secret.

```bash
docker compose build
docker compose up -d
```

Check the service at [http://localhost:3000/api/health](http://localhost:3000/api/health).

### Local / VPS

Use Node.js 22.18 or newer, install dependencies with `npm ci`, configure the environment, then run `npm run build` and `npm start`. Put the service behind HTTPS and a reverse proxy in a public VPS deployment.

## API endpoints

- `GET /api/health` — health check
- `GET /api/news/feed` — news feed
- `GET /api/news/trending` — trending topics
- `GET /api/news/search` — search articles
- `GET /api/user/quota` — current quota
- `POST /api/ai/synthesize` — AI synthesis
- `POST /api/ai/article` — AI article brief
- `/api/mcp` — personal-news MCP endpoint
- `/api/admin/*` — protected admin endpoints

Admin API requests must send the token in the `x-admin-token` HTTP header. Do not send admin tokens in URL query parameters.

## Storage notes

On Netlify, quota and shared cache data use Netlify Blobs. The AI Provider Manager also uses Netlify Blobs for saved settings. Outside Netlify, the current implementations fall back to process-local memory; those values are not shared across instances and may be lost when a process restarts. Do not treat local-memory mode as durable production storage.

## CI checks

GitHub Actions runs the following checks for pull requests targeting `main`:

```bash
npm ci
npm run lint
npm test
npm run build
```

A green CI run validates the code checks, but it does not verify external API credentials or the health of a deployed hosting environment. After deployment, check `/api/health` and exercise the main API flows.

## Security

- Never commit `.env` files or real API keys.
- Use a unique, high-entropy `ADMIN_SECRET`.
- Use a separate, stable `AI_SETTINGS_ENCRYPTION_KEY` for UI-managed provider keys.
- Keep admin credentials in the `x-admin-token` header.
- Review [SECURITY.md](SECURITY.md) before reporting a vulnerability.

## License

MIT. See [LICENSE](LICENSE).
