# Nagrik security test results

Date: 14 December 2026. Branch: `security-hardening`. A row is PASS only when that command or workflow job was executed and succeeded.

| Test | Tool | Status | Result | Findings | Correction | Remaining |
|---|---|---|---|---|---|---|
| Unit tests | Vitest `npx vitest run` | Executed locally | PASS | 28 files, 149 tests | Voice-byte regression test added | None in this suite |
| Typecheck | `npx tsc --noEmit` | Executed locally | PASS | Exit 0 | CI generates route types with `next typegen` before `tsc` | Local pass uses types from the running dev server |
| Dependency advisories | `npm audit` | Executed locally | PASS | 0 vulnerabilities | `cross-spawn` 7.1.1, `minimatch` 11.0.13 | A clean audit is not a malware proof |
| Secret patterns | `node scripts/secret-scan.mjs` | Executed locally | PASS | No tracked match. Values not printed | Scanner is in CI | Git history before this tree was not scanned |
| ESLint | `npx eslint .` on commit `0b44bec` | GitHub Actions run 49327979796 | PASS | 0 errors | Admin list and nav menu no longer set state synchronously in an effect | 3 warnings remain and do not fail the job |
| Production build | `npm run build` | GitHub Actions run 49327979796 | PASS | Job "Lint, types, tests, build" succeeded | `next typegen` runs first | Not re-run locally. `next dev` owns `.next` |
| CodeQL | GitHub codeql-action | Run 49327979796 | PASS | Job succeeded | Workflow added | This later commit was not in that run |
| Gitleaks | gitleaks-action | Run 49327979796 | PASS | Secret-scan job succeeded | Workflow added | Private-repo license was not required for that run |
| Security workflow, all jobs | GitHub Actions | Run 49327979796 on `0b44bec` | PASS | Five jobs succeeded | See audit report | Re-run after the voice-note commit |
| Auth outage gate | Vitest `tests/security-gates.test.ts` | Executed | PASS | Protected prefixes and `/admin` | `proxy.ts` redirects when auth cannot be verified | Live cookie flags not checked |
| Places redirect allowlist | Vitest | Executed | PASS | Google hosts accepted, metadata host rejected | Manual redirect plus host check | Not tested against the live Places API |
| Admin role write | Vitest source check | Executed | PASS | Member editor update omits `role` | Existing column grant left in place | Live admin session not tested |
| Voice container | Vitest | Executed | PASS | WebM and Ogg headers accepted, text rejected | `voiceBytesMatch` before upload | A valid unusual container would be rejected |
| GIF and tile allowlists | Vitest | Executed | PASS | Loopback and lookalike hosts rejected | Existing allowlists kept | No live fetch |
| OWASP ZAP | — | Not executed | BLOCKED | No authorized target | — | Needs a staging URL and permission |
| Semgrep | — | Not executed | BLOCKED | Not installed | CodeQL ran instead on the previous commit | Optional later |
| Bandit | — | Not executed | NOT APPLICABLE | No Python application code | — | — |
| pip-audit | — | Not executed | NOT APPLICABLE | No Python dependencies | — | — |
| Trivy | — | Not executed | NOT APPLICABLE | No container image | — | — |
| Browser Chrome, Firefox, Edge | — | Not executed this pass | BLOCKED | — | — | Needs a person on those browsers |
| Load test | — | Not executed | BLOCKED | Production stress was not authorized | — | — |
| Hosted map tables | `node --env-file=.env.local scripts/check-map-privacy.mjs` | Executed | PASS | Four map tables exist. Anonymous trip read returned no rows | Grants SQL was applied by the owner | A second signed-in member was not used |
| Production health gate | Vitest | Executed | PASS | Production without a database is HTTP 503 | `healthReady` | Not called on the live host |
| Backup restore | — | Not executed | BLOCKED | No backup was restored | Documented as untested | Name an owner and record one restore |
| Razorpay webhook size | Vitest `tests/payments.test.ts` | Executed | PASS | Empty and oversized bodies are rejected before fulfilment | 64 KB cap in the webhook route | Signature checks were already present. Not redeployed |
| Independent penetration test | — | Not executed | BLOCKED | An AI review is not a penetration test | — | Hire an independent tester before launch |

Login, logout, password reset, and a full click-through of registration were not executed in this pass. Do not treat them as passed.
