# Security Summary

**Reviewed Files**: 36
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cookie CSRF Origin Verification | `src/middleware/auth.ts`, `src/server/authRoutes.ts` | 30, 229 | Cookie-authenticated mutation checks compared `Origin` against raw `X-Forwarded-Host`/`Host` headers, and cookie-backed sign-out did not require CSRF verification. | High | Fixed | Validated cookie-mutation `Origin` strictly against the server's trusted `getAllowedOrigins(req)` allowlist (or `X-Requested-With: XMLHttpRequest`) and enforced the same CSRF check on cookie-authenticated `POST /api/auth/signout`. |
| Production Port & Dev Bundler Loading | `server.ts`, `package.json` | 21, 52 | The server hardcoded port `3000` (ignoring Render's `process.env.PORT`), imported Vite unconditionally at module startup, and placed runtime/build tools (`tsx`, `tailwindcss`) in `devDependencies`. | High | Fixed | Bound to `Number(process.env.PORT) || 3000` on `0.0.0.0`, lazy-imported Vite only when `NODE_ENV !== 'production'`, added `dist/index.html` startup verification and graceful `SIGTERM`/`SIGINT` pool shutdown, and moved `tsx` and `tailwindcss` to `dependencies`. |
| Managed PostgreSQL TLS & Connection String | `src/db/index.ts`, `src/db/drizzle.config.ts` | 595, 6 | Database connectivity only accepted `SQL_HOST`/`SQL_USER` without `DATABASE_URL`, `SQL_PORT`, or TLS/SSL, causing connections and migrations against Render/external PostgreSQL to fail. | High | Fixed | Added `DATABASE_URL` and `SQL_PORT` support with TLS/SSL negotiation (`DB_SSL` and automatic detection for `sslmode=require` / Render / Neon / Supabase) in both the runtime pool and `drizzle.config.ts`, plus a `db:push` npm script. |
| Render CORS Allowlist Support | `src/middleware/security.ts` | 113 | Production deployments on Render (`RENDER_EXTERNAL_URL`) were blocked by CORS unless `ALLOWED_ORIGINS` was manually configured. | Medium | Fixed | Added `process.env.RENDER_EXTERNAL_URL` alongside `APP_URL` and `ALLOWED_ORIGINS` in `getAllowedOrigins(req)` while keeping wildcard CORS forbidden and host header reflection disabled. |
| Raw Database Error Logging | `src/db/users.ts` | 24 | `getOrCreateUser` logged the full database error object, which could include query parameters or connection metadata in production logs. | Low | Fixed | Restricted error logging to `error.message` only, matching all other server route error handlers. |
| Unused Environment Variables | `.env.example` | 2 | `.env.example` listed legacy Supabase variables (`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`) that are not used anywhere in the application. | Low | Fixed | Replaced `.env.example` with only the exact environment variables read by the server, Drizzle config, CORS allowlist, and Firebase Admin token verifier. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Passwords & Session Storage | `src/server/authService.ts`, `src/server/authRoutes.ts` | Passwords are salted per user and hashed with Node `scrypt` + timing-safe comparison; opaque 256-bit session tokens are stored only as SHA-256 hashes in `auth_sessions` and delivered via `HttpOnly` cookies (`Secure; SameSite=None; Partitioned` over HTTPS) rather than `localStorage`. |
| Dual Auth & Token Verification | `src/middleware/auth.ts`, `src/lib/firebase-admin.ts` | Every protected `/api/*` endpoint verifies either a hashed server session or a Firebase ID token (`adminAuth.verifyIdToken`, which uses public JWKS and requires no private service account key). |
| Store-Wise Tenant Isolation | `src/middleware/auth.ts`, `src/server/routes.ts` | `requireStore` derives `req.storeId` strictly from the authenticated user's `uid`, and every read, create, update, delete, export, and relation check scopes queries by `storeId`. |
| Prescription Upload & Download Privacy | `src/server/routes.ts`, `src/utils/sanitize.ts` | Uploads enforce `5 MB` file limits, `64 KB` field limits, explicit customer consent, sanitized filenames, and JPEG/PNG/WEBP magic-byte verification on both upload and retrieval, served with `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, and `Cache-Control: private, no-store`. |
| SQL Injection & Input Validation | `src/server/routes.ts`, `src/server/authRoutes.ts`, `src/db/index.ts` | All queries use parameterized Drizzle ORM expressions, all request payloads are validated with `zod`, text inputs are stripped of HTML/control characters, and unrecognized predicates in the local fallback engine fail closed. |
| Rate Limiting & Exposed File Blocking | `src/middleware/security.ts`, `server.ts`, `vite.config.ts` | Global (`/api`: `120/min`), sensitive (`20/min`), and auth (`25/15min`) rate limiters protect endpoints; `exposedFilesGuard` and Vite `server.fs.deny` block direct access to `.env`, `.data`, `server.ts`, `src/server`, `src/db`, `package.json`, and config files. |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` reports only one moderate dev-only advisory on transitive `esbuild <=0.24.2` inside CLI tool `drizzle-kit` (never bundled or executed by the Express runtime; runtime `vite ^8.3.0` and `esbuild ^0.25.0` are patched). |

## PoC Verification

### Cookie-Authenticated Cross-Site Request & Header Spoofing Check
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Request Forgery / Header Reflection |
| Impact | High |
| Affected File | `src/middleware/auth.ts:25`, `src/server/authRoutes.ts:229` |
| Test Scenario | A third-party page sends `POST /api/store` or `POST /api/auth/signout` carrying the user's `mr_session` cookie with `Origin: https://untrusted.example` and a spoofed `X-Forwarded-Host: untrusted.example`, without `X-Requested-With: XMLHttpRequest`. |

#### How It Was Fixed
Replaced raw `X-Forwarded-Host` matching in `hasValidCookieCsrfSignal` with strict lookup against `getAllowedOrigins(req)` and enforced `hasValidCookieCsrfSignal` on `POST /api/auth/signout` in addition to `requireAuth`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api` middleware stack at `server.ts:39` (`corsMiddleware`). | `getAllowedOrigins(req)` ignores spoofed `X-Forwarded-Host` and rejects `https://untrusted.example` with HTTP `403`. |
| 2 | Even if `Origin` is omitted on a same-origin/proxy request, cookie-authenticated mutations reach `hasValidCookieCsrfSignal` at `src/middleware/auth.ts:25` or `src/server/authRoutes.ts:229`. | Neither `X-Requested-With: XMLHttpRequest` nor an allowlisted `Origin` is present. |
| 3 | Guard aborts before executing the route handler or revoking the session. | Returns HTTP `403` (`Forbidden: Missing CSRF verification header`). |

#### Conclusion
**Fix Verified** — Cookie-authenticated mutations and sign-out requests cannot be triggered from untrusted origins or via spoofed host headers.

### Cross-Store Batch Ownership & Prescription Spoofing Check
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Data Tampering & Disguised File Upload |
| Impact | High |
| Affected File | `src/server/routes.ts:1037, 1423` |
| Test Scenario | Store A attempts `PUT /api/batches/:id` with Store B's `medicineId`, or uploads an HTML script renamed as `prescription.png` to `POST /api/orders`. |

#### How It Was Fixed
Verified both target `medicineId` and `batch.id` belong to `req.storeId` before updating, and validated uploaded and retrieved prescription buffers against JPEG/PNG/WEBP magic-byte signatures.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PUT /api/batches/:id` resolves `storeId` from the verified session in `requireStore` and queries `medicines` with `and(eq(medicines.id, parsed.data.medicineId), eq(medicines.storeId, storeId))` at `src/server/routes.ts:1426`. | Cross-store `medicineId` returns no rows; handler returns HTTP `404`. |
| 2 | `POST /api/orders` runs `verifyImageMagicBytes(req.file.buffer, req.file.mimetype)` at `src/server/routes.ts:1037`. | Non-image bytes fail JPEG/PNG/WEBP signature verification; handler returns HTTP `400`. |
| 3 | `GET /api/prescriptions/:id` scopes lookup by `storeId`, re-verifies magic bytes at `src/server/routes.ts:1132`, and serves with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Stores remain strictly isolated across every query and mutation, and only authentic, consent-confirmed prescription images can be stored or viewed by their owning store.

<!-- Medical Reminder — Firebase Edition (v2.0.0) -->
