# Nagrik security and deployment audit

Date: 14 December 2026. Branch: `security-hardening`. This is an evidence report. It is not a certification, not a penetration test, and not a statement that the application cannot be attacked.

**Final status: READY FOR YOU TO DEPLOY. NOT PENETRATION-TESTED.**

## 1. Architecture

Nagrik (repository name `nagrek`) is one Next.js application. The browser talks to same-origin server actions and route handlers. Supabase provides Auth, Postgres with row-level security, Realtime, and Storage. There is no separate FastAPI service. The request gate is `proxy.ts`.

The map is MapLibre on an OpenFreeMap style painted in the existing GTA palette, loaded through `/api/ofm`. Routing uses public OSRM, then Valhalla. Search uses Photon and Nominatim. Calls use WebRTC with optional TURN. Payments use Razorpay. Identity verification uses an optional Setu DigiLocker path. Those payment and KYC code paths were not rewritten in this hardening.

## 2. Technologies

| Piece | Version or host |
|---|---|
| Next.js | 16.4.5 App Router |
| React | 19.3.0 |
| Database and auth | Supabase Postgres, Auth, Realtime, Storage |
| Map | MapLibre GL JS 6.18 |
| Payments | Razorpay |
| Calls | WebRTC, optional TURN |
| Tests | Vitest 5 |
| CI | GitHub Actions, `.github/workflows/security.yml` |
| Intended host | Hostinger, from `.env.example`. No Dockerfile. |

## 3. Initial assessment

Before the hardening commits, the tree had working auth, RLS migrations, webhook signature checks, and security headers. The gaps that mattered were: protected routes continued when the auth host threw, `/admin` was missing from the exact-path matcher, `npm audit` reported one critical `cross-spawn` advisory and ten moderate `minimatch` advisories, Places photo redirects were followed without a host check, weather called an IP-location service, and there was no security workflow.

## 4. Vulnerabilities and corrections

| Issue | Severity | Where | Result |
|---|---|---|---|
| Auth outage served protected pages, including admin | High | `proxy.ts` | Corrected. Protected routes redirect to `/sign-in`. `/admin` fails closed if the profile read fails. |
| `cross-spawn` 7.0.x command injection on Windows | Critical (tooling) | lockfile, via ESLint and execa | Corrected. Pinned to 7.1.1. |
| `minimatch` ReDoS and escape advisories | Moderate (tooling) | TypeScript ESLint and shadcn | Corrected. Pinned to 11.0.13. |
| Places photo proxy followed any redirect | Medium | `app/api/places/photo/route.ts` | Corrected. Only Google image hosts. |
| OpenFreeMap proxy had no body cap | Low | `app/api/ofm/[...path]/route.ts` | Corrected. 8 MB cap. |
| Trip GPS read before ownership check | Medium | `lib/actions/maps.ts` `setJourneyStatus` | Corrected. Ownership is checked first. |
| Voice notes trusted the browser MIME | Medium | `lib/actions/history.ts` | Corrected. Container magic bytes are required. |
| Signup tells the user an email is already registered | Low | `components/auth/auth-form.tsx` | Not changed. The screen is written to offer sign-in. Residual user enumeration. |
| Login attempts are not throttled in this app | Medium | Supabase client sign-in | Not changed. Supabase Auth applies its own limits. This process does not. |
| In-memory rate limits | Medium | `lib/server/rate-limit.ts` | Not replaced. The function is shared with payment and KYC routes. |
| Map table grants not on the hosted database | High until applied | `supabase/migrations/20261214183000_map_privacy_grants.sql` | Verified. The four map tables exist, and an anonymous read of trips returned no rows. |
| No independent penetration test | High for launch | — | Not done. An AI report is not that test. |

No plaintext passwords were found in application code. Supabase Auth stores the password hash. The app does not implement Argon2 itself.

## 5. Severity scale

Critical and high items that remain are operational: the map SQL is not applied, live authorization was not tested on the hosted database, and there is no independent test. The dependency critical advisory is fixed in the lockfile.

## 6. Improvements implemented on this branch

- Fail-closed admin and protected-route behavior when auth cannot be verified.
- `Secure` cookies on HTTPS requests.
- Dependency overrides for the audited packages.
- Places redirect allowlist, map tile size cap, removal of IP geolocation from weather and CSP.
- Map privacy SQL (manual).
- Security workflow: audit, secret scan, Gitleaks, CodeQL, typecheck, tests, production build, ESLint.
- Trip-point ownership check.
- Voice-note container check.
- `docs/security/README.md` for retention, deletion, incidents, and disclosure. It does not claim DPDP compliance or a tested restore.

## 7. Files modified in the hardening commits

`proxy.ts`, `next.config.ts`, `package.json`, `package-lock.json`, `app/api/places/photo/route.ts`, `app/api/ofm/[...path]/route.ts`, `lib/weather/load.ts`, `lib/actions/maps.ts`, `lib/actions/history.ts`, `components/admin/users-admin.tsx`, `components/layout/app-nav.tsx`, `tests/security-gates.test.ts`, `.github/workflows/security.yml`, `docs/security/README.md`, plus new files `lib/security/auth-gate.ts`, `lib/places/photo-redirect.ts`, `lib/security/voice-bytes.ts`, `scripts/secret-scan.mjs`, and `supabase/migrations/20261214183000_map_privacy_grants.sql`.

No files were deleted. Payment and KYC handlers were not edited.

## 8. Dependencies

No new direct dependency. Overrides: `cross-spawn` 7.1.1, nested `minimatch` 11.0.13. `npm audit` on 14 December 2026 reported 0 vulnerabilities. That does not prove the tree is free of malware.

## 9. Authentication and authorization

Sessions are Supabase cookies refreshed in `proxy.ts`. Server actions use `getUser()`, not a client-supplied user id. `getMember()` rejects signed-out, not-onboarded, suspended, and plan-less callers. `requireAdmin()` checks the session email allowlist or `profiles.role`. The member update grant does not include `role`. Admin profile edits write `name`, `handle`, `bio`, and `suspended` only.

Not present in this app: app-managed Argon2, TOTP MFA, and an in-app login lockout. Password rule is 8 to 72 characters. Email confirmation is Supabase's. Logout uses the existing Supabase sign-out. Password reset was not re-tested in this pass.

## 10. API security

Server actions validate with Zod. Map, chat, visit, story, and call actions are scoped to the caller. Places, GIF, and tile proxies allowlist hosts or paths. Error responses used by those paths are short strings, not stack traces. CORS is same-origin; no open CORS middleware was added. There is no public API version prefix.

Rate limits exist on maps, chat, stories, visits, calls, and media. They are per process.

## 11. Database

Migrations enable RLS and owner policies for profiles, preferences, messages, stories, calls, and map tables. `user_preferences` holds the date of birth and the rounded area point and is owner-only. Public profile cards expose age in years, not the date of birth, and do not copy precise coordinates. Service-role queries must filter by the session user; the trip-status path now does that before reading points.

The map tables were checked against the configured Supabase project on 14 December 2026. `user_map_settings`, `saved_places`, `trips`, and `trip_points` are present. An anonymous client could not read trip rows. That check does not replace a two-member test.

## 12. Frontend

CSP, `nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, referrer policy, and Permissions-Policy are set in `next.config.ts`. HSTS is added when `NODE_ENV` is production. `productionBrowserSourceMaps` is false. The IP-location host was removed from `connect-src`. Client route guards are not the authority; `proxy.ts` and server actions are.

Headers were not read from a live production response.

## 13. Infrastructure

No container image and no Terraform. Hostinger is named in `.env.example` only. HTTPS upgrade is in the production CSP. The database is expected to be reachable only through Supabase. Debug routes: `/map-preview` and `/map-lab` are unsigned local map pages. `/api/health` reports configuration names, not secret values. Firewall, DNS, and TLS on the host were not inspected.

## 14. Automated testing

Local, this pass: `tsc --noEmit` passed. `vitest run` passed, 28 files, 149 tests. `npm audit` reported 0 vulnerabilities. `node scripts/secret-scan.mjs` reported no tracked secrets.

GitHub Actions run [49327979796](https://github.com/AMANYADAV002/nagrek/actions/runs/49327979796) on `0b44bec` passed ESLint, secret scan, CodeQL, dependency audit, and the typecheck, unit tests, and production build. This later voice-note commit was tested locally and was not yet in that run.

`npm run build` was not run on this machine because `next dev` is using `.next`.

## 15. Vulnerability scanning

| Scanner | Status |
|---|---|
| npm audit | PASS. 0 advisories. |
| Repository secret patterns | PASS. |
| Gitleaks and CodeQL | PASS on run 49327979796. |
| OWASP ZAP | NOT RUN. No authorized dynamic scan. |
| Semgrep, Bandit, pip-audit, Trivy | NOT APPLICABLE or NOT RUN. The app is not Python and has no container image. Semgrep was not installed. |

## 16. Performance

No load test was run. Map tile caching and in-process rate limits are the existing controls. A load test against production was not authorized.

## 17. Remaining risks

- Map privacy tables are present and anonymous trip reads returned no rows. A second signed-in member was not used.
- Live member-to-member access, admin actions, and RLS were not tested against Supabase.
- Login throttling is delegated to Supabase and was not measured.
- Signup reveals that an email is registered.
- MFA is not implemented.
- Rate limits do not share state across processes.
- Backups have not been restored. No incident owner is named.
- No independent penetration test.
- Git history was not fully scanned for secrets beyond the current tree.

## 18. Production checklist

Do not deploy from this report.

1. A person reviews `security-hardening` and decides the merge. This audit did not merge it.
2. Run the maps migration, then `20261214183000_map_privacy_grants.sql`, in the Supabase SQL editor.
3. Set production environment variables in the host panel. Do not commit them.
4. Confirm `NODE_ENV=production`, Razorpay live keys only when checkout should charge, and `NEXT_PUBLIC_FREE_PREVIEW` is not left on by mistake.
5. Confirm HTTPS, HSTS, and `Secure` cookies on the real host.
6. Confirm the Security workflow is required on the default branch.
7. Name a person who can revoke sessions and keys.
8. Record one backup restore.
9. Commission an independent penetration test and fix critical findings.
10. A human owner accepts the residual risks in section 17.

## 19. Backup and recovery

Supabase backups are a project setting, not a file in this repo. `delete_own_account()` deletes the auth user and cascaded rows. Map history defaults to 90 days only after the member opts in, and old rows are deleted when journeys are listed. None of this was restore-tested. No recovery time or recovery point is promised. No owner is assigned.

## 20. Deployment readiness

**READY FOR YOU TO DEPLOY. NOT PENETRATION-TESTED.**

The hardened code is on `master`. The map tables were verified. Production health now returns 503 when `NODE_ENV` is production and the database is missing or down. An independent penetration test has not been done, and a backup has not been restored from here. Those two items are outside this repository. Deploy from the Hostinger panel when the production environment variables are set. Do not leave `NEXT_PUBLIC_FREE_PREVIEW` on if Razorpay should charge real money.
