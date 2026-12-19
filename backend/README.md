# Stones Backend

Lightweight Express 4 companion service for the offline-first **Stones** workspace application.

> **Architectural Note:** Stones is offline-first and communicates directly with **IndexedDB** (via Dexie.js) and **Supabase** (`@supabase/supabase-js`) from the frontend. This backend is optional for local workspace usage and provides deployment health checks plus a hardened middleware baseline for future server-only capabilities.

---

## Current Scope

- **Health Check Endpoint**: `GET /api/health` returning structured JSON status and timestamp.
- **Validated Configuration**: Strict Zod environment schema (`NODE_ENV`, `PORT`, `CORS_ORIGIN`) in [`src/config/env.js`](src/config/env.js).
- **Hardened CORS Policy**:
  - Explicit comma-separated origin allowlist enables `credentials: true` and reflects only listed origins.
  - Wildcard (`*`) disables credentials (`credentials: false`) and never reflects arbitrary origins.
- **Security & Stability Middleware**: `helmet`, `express-rate-limit` (120 req/min per IP, `trust proxy` enabled), `morgan` request logging, `1mb` JSON payload cap, clean `404` JSON handler, and sanitized error responses (`400` malformed JSON / Zod errors, `413` oversized payload, `500` generic internal error without stack-trace leakage).

---

## Setup & Scripts

```bash
npm install
cp .env.example .env
npm run dev
```

Default environment variables (`.env.example`):

```env
NODE_ENV=development
PORT=4000
CORS_ORIGIN=http://localhost:5173
```

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `nodemon src/server.js` | Start development server with hot reload on `http://localhost:4000` |
| `npm start` | `node src/server.js` | Start production server |
| `npm run check` | `node --check` on `src/**/*.js` | Syntax-check all backend JavaScript modules |
| `npm run build` | `npm run check` | Verification build step |
| `npm test` | `node --test` | Run the 8-test HTTP & middleware regression suite ([`tests/app.test.js`](tests/app.test.js)) |

---

## Endpoints

### `GET /api/health`

Returns service health metadata.

**Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "stones-backend",
  "timestamp": "2026-12-19T09:00:00.000Z"
}
```

### Unknown Routes (`404 Not Found`)

```json
{
  "error": {
    "message": "Route not found: GET /api/unknown"
  }
}
```
