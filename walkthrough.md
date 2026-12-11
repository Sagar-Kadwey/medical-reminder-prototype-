# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| CORS Host Header Reflection | `src/middleware/security.ts` | 105 | `getAllowedOrigins` trusted arbitrary `X-Forwarded-Host` and `Host` headers when building the CORS allowlist, and omitted `no-store` caching and cross-site mutation checks. | High | Fixed | Restricted dynamic CORS matching to trusted Cloud Run host patterns resolved via Express `trust proxy`, rejected cross-site mutations (`Sec-Fetch-Site: cross-site`), and enforced `Cache-Control: no-store, private` on all API responses. |
| Fail-Open Query Fallback | `src/db/index.ts` | 153 | The in-memory database fallback returned `true` for unrecognized filter predicates, risking cross-store data exposure or unintended updates/deletes if an unsupported filter were used. | High | Fixed | Added explicit `or` support and changed the fallback return to fail closed (`chunks.length === 0`) so unrecognized filters never match records across stores. |
| Sensitive Endpoint & Prescription Hardening | `src/server/routes.ts` | 43, 1072 | Prescription downloads lacked sensitive rate limiting and magic-byte verification on serve, `multer` lacked multipart field limits, and `PUT /api/batches/:id` did not verify target `medicineId` ownership. | Medium | Fixed | Added `sensitiveLimiter` to settings, deletes, and prescription downloads; enforced `ALLOWED_PRESCRIPTION_MIMES` and `verifyImageMagicBytes` before serving prescriptions; capped `multer` field limits (`64 KB`, `10` fields); bounded search query length; and verified `medicineId` ownership on batch updates. |
| Config & Repository File Exposure | `src/middleware/security.ts`, `vite.config.ts` | 12, 57 | Direct HTTP requests to `/vite.config.ts`, `/metadata.json`, `/drizzle.config.ts`, and `/README.md` were not blocked in `exposedFilesGuard` or Vite `server.fs.deny`. | Medium | Fixed | Added server configuration, metadata, schema, and documentation paths to both `BLOCKED_PATH_PREFIXES` and `server.fs.deny` (while keeping public Firebase web config importable), plus `X-Permitted-Cross-Domain-Policies: none` and `Origin-Agent-Cluster: ?1`. |
| Token Format Validation & Session Cleanup | `src/middleware/auth.ts`, `src/context/AuthContext.tsx`, `src/components/AuthView.tsx` | 25, 163 | Bearer tokens passed directly to Firebase verification without JWT shape checks, and password form inputs persisted when switching auth modes. | Low | Fixed | Enforced 3-segment JWT format validation before calling `adminAuth.verifyIdToken`, cleared all user/store/error state on sign-out, and cleared password inputs on auth mode switches. |
| Secret & Credential Ignore Rules | `.gitignore` | 9 | `.gitignore` excluded `.env*` files but did not explicitly ignore private key certificates, service account JSON files, or local Firebase cache logs. | Low | Fixed | Added ignore rules for `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.crt`, `*service-account*.json`, `*credentials*.json`, `.firebase/`, and `firebase-debug.log*`. |
| Dependency Audit (`esbuild` Dev Advisory) | `package.json`, `bun.lock` | 23 | `bun audit` reported a moderate advisory on transitive `esbuild <=0.24.2` pulled in by CLI-only `drizzle-kit`. | Low | Verified Safe | Confirmed `drizzle-kit` is never bundled or executed by the Express/Vite runtime, while runtime `vite` (`^8.3.0`) and `esbuild` (`^0.25.0`) are patched and fronted by `corsMiddleware`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Environment Variables | `.env.example`, `src/db/index.ts`, `src/lib/firebase.ts` | Database credentials (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`) remain strictly server-side in `process.env` with zero `VITE_*` exposure; only public Firebase client config is bundled. |
| Authentication & Session Enforcement | `src/context/AuthContext.tsx`, `src/middleware/auth.ts` | Google Sign-In and Email/Password authentication + password hashing are managed by Firebase Auth; every protected `/api/*` endpoint verifies a valid Firebase ID Bearer token via `firebase-admin`. |
| Store & Tenant Isolation | `src/middleware/auth.ts`, `src/server/routes.ts` | `requireStore` derives `req.storeId` from the verified token's `uid`, and every read, update, delete, export, and relation check scopes strictly by `storeId`. |
| Database Queries | `src/db/index.ts`, `src/server/routes.ts` | All queries use parameterized Drizzle ORM bindings with connection/statement timeouts (`15s`) and least-privilege `SQL_USER` credentials. |
| XSS & Safe Rendering | `src/utils/sanitize.ts`, React components | `sanitizePlainText` and `sanitizeMultilineText` strip HTML tags/control characters on ingestion, React escapes all rendered text with zero `dangerouslySetInnerHTML`, and WhatsApp links enforce `https://wa.me/...` with `noopener,noreferrer`. |
| Production Error Hygiene | `server.ts`, `vite.config.ts`, `src/db/drizzle.config.ts` | Production builds disable source maps (`sourcemap: false`), drizzle verbosity is disabled in production, and API error handlers return generic JSON messages without stack traces. |

## PoC Verification

### Forged Host Header CORS & Cross-Site Mutation Check
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Policy Bypass via Header Spoofing |
| Impact | High |
| Affected File | `src/middleware/security.ts:105` |
| Test Scenario | A cross-origin client sends `POST /api/customers` with `Origin: https://evil.example`, `X-Forwarded-Host: evil.example`, and `Sec-Fetch-Site: cross-site`. |

#### How It Was Fixed
Removed untrusted `X-Forwarded-Host` and arbitrary `Host` header reflection from `getAllowedOrigins`, restricted dynamic host matching to validated Cloud Run hostnames via Express `trust proxy`, and blocked cross-site mutations (`Sec-Fetch-Site: cross-site`) from unapproved origins.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `/api` middleware stack at `server.ts:36` (`corsMiddleware`). | Enters origin & fetch-site check |
| 2 | `getAllowedOrigins(req)` (`src/middleware/security.ts:82`) ignores `X-Forwarded-Host: evil.example` and checks `req.hostname` against `TRUSTED_CLOUD_RUN_HOST_RE`. | `https://evil.example` is never added to `allowedOrigins` |
| 3 | `corsMiddleware` evaluates `MUTATING_METHODS.has('POST') && fetchSite === 'cross-site'` (`src/middleware/security.ts:142`). | Returns HTTP `403` (`Cross-site mutation request blocked.`) |

#### Conclusion
**Fix Verified** — Spoofed host headers cannot inject untrusted origins into the CORS allowlist, and cross-site API mutations are rejected before reaching route handlers.

### Fail-Closed Fallback Filter & Cross-Store Batch Tampering Check
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Access / Fail-Open Query Predicate |
| Impact | High |
| Affected File | `src/db/index.ts:153`, `src/server/routes.ts:1374` |
| Test Scenario | An authenticated Store A user calls `PUT /api/batches/:id` supplying a `medicineId` owned by Store B, or an unsupported filter predicate reaches the in-memory DB adapter. |

#### How It Was Fixed
Changed `matchesSql` in `src/db/index.ts` to fail closed (`return chunks.length === 0`) for unrecognized predicates and added an explicit `medicineId` + `storeId` ownership lookup in `PUT /api/batches/:id` before updating the batch.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PUT /api/batches/:id` passes `requireAuth` and `requireStore`, setting `storeId = Store A`. | Request reaches `src/server/routes.ts:1374` |
| 2 | Handler queries `medicines` with `and(eq(medicines.id, StoreB_MedicineId), eq(medicines.storeId, StoreA_Id))`. | `matchesSql` enforces both predicates and returns `[]` |
| 3 | Handler sees `!med` at `src/server/routes.ts:1380` and aborts before `db.update(batches)`. | Returns HTTP `404` (`Medicine not found in your store.`) |

#### Conclusion
**Fix Verified** — Cross-store entity references are blocked at the route layer and unrecognized filter expressions fail closed in the fallback database engine.

### Prescription Integrity & Spoofed Upload Check
#### Summary
| Field | Value |
|---|---|
| Issue Type | Disguised File Upload & Unthrottled Media Retrieval |
| Impact | Medium |
| Affected File | `src/server/routes.ts:43,1072` |
| Test Scenario | A caller uploads an HTML file disguised as `rx.png`, or repeatedly requests `GET /api/prescriptions/:id`. |

#### How It Was Fixed
Enforced `verifyImageMagicBytes` on both upload (`POST /api/orders`) and retrieval (`GET /api/prescriptions/:id`), bounded multipart field sizes in `multer`, and applied `sensitiveLimiter` (`20/min`) to prescription downloads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Upload passes `multer` limits (`5 MB` file, `64 KB` field) and reaches `src/server/routes.ts:1003`. | Binary bytes checked by `verifyImageMagicBytes` |
| 2 | HTML bytes (`<script>...`) fail PNG/JPEG/WEBP signature verification. | Upload rejected with HTTP `400` |
| 3 | Valid retrievals on `GET /api/prescriptions/:id` pass `sensitiveLimiter`, verify `storeId` ownership, re-check MIME & magic bytes (`src/server/routes.ts:1090`), and return `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'`. | **Handled Safely** |

#### Conclusion
**Fix Verified** — Only genuine JPEG, PNG, or WEBP prescription images owned by the authenticated store can be stored or served, with strict rate limiting and anti-sniffing headers.
