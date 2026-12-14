# Nagrek security operations

This note describes controls that exist in the repository and the gaps that still need a person. It is not a DPDP compliance claim. Backup restoration has not been tested. No recovery owner is assigned.

## Data the app handles

Account email and session live in Supabase Auth. Profiles store a display name, handle, city, and area. Date of birth and the rounded public area point live on `user_preferences`, which is owner-only. Private navigation coordinates live on `saved_places`, `trips`, and `trip_points`. Messages, stories, calls, and visit records are separate tables. Payments and KYC rows exist; this hardening pass did not change them.

Public profile location is rounded to two decimal places before it is stored. The map does not copy a live GPS track onto the public profile. Weather no longer asks an IP-geolocation service for a point. If the browser denies location, the sky uses the saved city, then Bengaluru.

## Retention and deletion

Map history is off until the member turns it on. The settings row defaults to 90 days and allows 7 to 3650. That limit is stored. A scheduled delete of old trip points is not implemented.

Stories are readable by other members for 24 hours while they are not hidden. The row is not automatically removed after that.

`delete_own_account()` deletes the signed-in auth user. Profiles and dependent rows that use `on delete cascade` go with it. This has not been exercised against a production project from this pass. There is no separate export flow documented here.

## Sensitive data handling

Secrets belong in the host environment, not in source. `.env*` is gitignored except `.env.example`, which has empty placeholders. The service-role key is server-only. A Places photo request keeps the Google key on the server. TURN returns a short-lived credential, not `TURN_SECRET`.

Do not log raw GPS tracks, date of birth, payment payloads, or KYC documents. This pass did not audit every `console` call in production.

## Backups and restoration

Supabase project backups are a hosting setting. This repository does not configure them and does not prove a restore. Before launch, a person needs to record where backups live, who can restore them, and the result of one restore test. No recovery time or recovery point is promised here.

## Incident response

There is no on-call rota in this repository. Until one is named:

1. A person with Supabase and hosting access confirms the report.
2. They revoke affected sessions or keys outside this repo.
3. They keep a private note of what happened, what data was involved, and what changed.
4. They decide whether a user notice is required. This document does not make that decision.

## Vulnerability disclosure

There is no public security contact or bounty. Reports can be sent to the repository owner. An AI review is not a penetration test. Do not claim an external test unless the engagement and its findings exist.

## Logging

Auth failures, moderation actions, and visit checks are written by existing server code. There is no central alert sink in this repo. Rate limits stay in process memory. The limiter is imported by payment and KYC routes, so it was not replaced with a shared store in this pass. A second server process would not share those counters.

## Access and release

Admin actions go through `requireAdmin()`. The profile role column is not in the member update grant. An allowlisted email is promoted only from that server check, using the session email. `/admin` is in the request gate and fails closed when auth or the profile read cannot be verified.

The SQL in `supabase/migrations/` is not applied by the app. Run new files in the Supabase SQL editor. Do not run them against production from an automated job until a person has reviewed them. `20261214183000_map_privacy_grants.sql` must run after the maps migration. It revokes anonymous access to map tables and adds coordinate checks. It does not touch payment or KYC tables.

## What is still unverified

Live member-to-member access, live admin checks, payment and KYC behavior, production cookie flags, multi-instance rate limits, and row-level security on the hosted database. An independent penetration test has not been done. Nagrek is not ready for production on the strength of this document.
