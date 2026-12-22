# TLSEND Migration Audit

**Repository:** `ryujin-hue/TLSEND`  
**Audited branch:** `feat/cloudflare-firebase-rtdb-migration`  
**Audited base commit:** `090bd40741c7731a8f692404014f3d16aa0b0d13`  
**Audit date:** 2026-12-22  
**Status:** Migration implementation in progress on the feature branch. Production Firebase, Cloudflare and Vercel resources remain unchanged.

## 1. Executive summary

TLSEND is a Next.js 15 App Router application for managing Telegram media sends. The current implementation is built around Prisma/PostgreSQL, local filesystem uploads, `node-telegram-bot-api`, Sharp, and Next.js `after()` background execution.

The requested target architecture (Cloudflare Workers/OpenNext, Firebase Authentication, Firebase Realtime Database, Cloudflare R2 and Queues) is feasible in principle, but it is **not a configuration-only migration**. The database access layer, file storage, Telegram transport, background processing, authentication and deployment runtime all need deliberate changes.

The baseline findings below describe the original Vercel implementation. The feature branch now contains a Firebase sign-in layer, RTDB-backed application API routes, R2 media storage, a Cloudflare Queue producer/consumer, encrypted Telegram token storage, OpenNext configuration and deployment workflows. CI validation and external resource configuration remain outstanding.

## 2. Original stack (baseline)

- Next.js 15.5.15, React 19 and TypeScript.
- Tailwind CSS 3 and Radix UI components.
- Prisma 5.22 with PostgreSQL.
- `node-telegram-bot-api` for Telegram operations.
- Sharp for image metadata and thumbnails.
- Local uploads under `public/uploads`.
- Next.js `after()` to start background send processing.
- No existing Firebase integration was found in the inspected source.
- No existing Wrangler/OpenNext deployment configuration or GitHub Actions workflow was found in the repository tree.
- No dedicated test suite or test configuration was found in the repository tree.

## 3. Feature inventory

The repository includes dashboard pages for:
- Dashboard overview.
- Send workflow.
- Image upload and gallery.
- Telegram groups.
- Send history.
- Settings.

The API surface includes 26 route handlers:

| Area | Routes / capabilities |
|---|---|
| Dashboard | stats, recent activity, initialization |
| Groups | list/create, update/delete, toggle, test connection, recent chats |
| Images | upload, list/search/sort/paginate, update caption, delete, bulk delete |
| Sending | create job, job status, cancel, retry failed records |
| History | list, detail, export, statistics |
| Settings | profile/settings, bot token, bot info, Telegram ID, clear history, clear images |

The migration must preserve response contracts and UI behavior where practical. Every route must be included in the migration and test matrix.

## 4. Data model

The Prisma schema contains:
- User: email, password, name, bot token, Telegram ID and timestamps.
- Group: Telegram chat ID, title, type, active/test status and timestamps.
- Image: filename, local file path, thumbnail path, size, MIME type, dimensions, status, caption and timestamps.
- SendJob: status, total/completed/failed counts, delay, album settings, caption and lifecycle timestamps.
- SendRecord: job/group/image references, Telegram message ID, status, error, retry count and timestamps.

The Firebase data model must preserve these relationships and identifiers. A migration/import strategy and record-count verification must be designed before any production data is moved. Do not delete or mutate the original PostgreSQL database during this work.

## 5. Confirmed compatibility blockers

### 5.1 Prisma and PostgreSQL
Prisma is imported throughout the API and sender service. The current PostgreSQL schema and relational queries cannot simply be pointed at Firebase RTDB. Introduce a typed data-access layer and migrate each route/service to it.

### 5.2 Local filesystem storage
Image upload, deletion and sending use `fs`, `fs/promises`, `path`, `process.cwd()` and `public/uploads`. Workers do not provide a durable writable local filesystem. Move binary objects to R2 and store object keys/metadata in RTDB.

### 5.3 Sharp
Sharp is a native Node-oriented dependency and should not be assumed to run in the Workers runtime. Select and test a Workers-compatible image transformation approach, or generate thumbnails through a compatible image service. Preserve upload validation and dimensions.

### 5.4 Telegram SDK and Node streams
The sender and group test route use `node-telegram-bot-api` and Node file streams. Replace with Telegram Bot API HTTPS requests using `fetch` and `FormData`, with R2 object reads. Preserve photo and album behavior, error handling and rate-limit handling.

### 5.5 Background execution
The send route uses Next.js `after()`; retry invokes `processSendJob()` without awaiting it. This is not a durable queue design. Use Cloudflare Queues with idempotent job/record transitions, bounded retries, cancellation checks, and recoverable status updates.

### 5.6 Authentication and authorization
The dashboard layout calls `/api/init` on mount, and the inspected API handlers rely on a fixed `APP_USER_ID = 1` rather than verifying an authenticated administrator. No server-side Firebase token verification or route-level auth guard was found in the inspected files.

The init route automatically creates a placeholder user with `admin@localhost.com` and password `unused`. This behavior must be removed as part of the authentication migration. Never treat a client-side route guard as authorization.

### 5.7 Secrets and ownership checks
The Telegram bot token is stored in the User record and settings routes update it. All routes that access settings, groups, images, jobs and history need a consistent authenticated-admin check. The group test route currently looks up a group by ID without an explicit user ownership filter. Re-check ownership in the new service layer.

## 6. Sender behavior that must be preserved and tested

- Individual photo sends.
- Album/media-group sends, grouped by Telegram chat.
- Caption precedence: job caption, then image caption.
- Configurable delay.
- Telegram 429 retry-after handling.
- Bounded retries for individual sends.
- Per-record sent/failed state and job counters.
- Cancellation checks during processing.
- Retry of failed records.
- Final job state and completion timestamp.

Potential correctness issues to address during migration:
- Album sends do not persist returned Telegram message IDs in the current sender.
- Final job status is marked `completed` unless every send failed; partially failed jobs therefore need an explicit, consistent partial-success state or documented behavior.
- Cancellation and retry operations need atomic state transitions to prevent duplicate sends.
- Queue delivery can be at-least-once; handlers must be idempotent to avoid duplicate Telegram messages.

## 7. Target architecture

- Next.js App Router deployed using OpenNext on Cloudflare Workers.
- Firebase Authentication for administrator sign-in.
- Server-side verification of Firebase ID tokens, including signature and standard claims; enforce the configured administrator allowlist server-side.
- Firebase RTDB for application records and settings, with deny-by-default Security Rules.
- Cloudflare R2 for original images and thumbnails.
- Cloudflare Queues for durable send jobs.
- Telegram Bot API via `fetch` and `FormData`.
- Wrangler configuration and GitHub Actions for checks; deployment gated behind explicit approval.

Do not place service-account private keys, Telegram bot tokens, Cloudflare API tokens or other secrets in source code, client bundles, workflow YAML or committed environment files. Use platform secrets/bindings.

## 8. Required migration sequence

1. Complete route-by-route and UI data-contract mapping.
2. Design RTDB schema, indexes/query strategy, security rules and data export/import verification.
3. Implement and test Firebase ID-token verification and administrator authorization.
4. Implement typed RTDB repositories and migrate API routes without changing UI contracts.
5. Implement R2 upload/read/delete and replace local file references.
6. Implement Telegram Bot API transport and test single-photo and album behavior.
7. Implement Queues consumer, idempotency, retries, cancellation and progress reporting.
8. Add OpenNext/Wrangler configuration and Workers compatibility fixes.
9. Add CI checks and tests.
10. Run feature regression tests, create a migration PR, and wait for approval before production deployment or data cutover.

## 9. Acceptance criteria

- All 26 API route handlers have an explicit migration disposition and tests.
- All dashboard workflows remain functional.
- No runtime dependency on Prisma/PostgreSQL or writable local filesystem remains in the Workers deployment path.
- Firebase authentication and authorization are enforced server-side on every protected route.
- RTDB rules deny public access by default.
- R2 objects and RTDB metadata remain consistent through failed uploads/deletes.
- Queue processing is idempotent, observable, cancellable and retry-safe.
- Individual and album sends preserve intended behavior and Telegram rate limits.
- Lint, typecheck, unit, integration and production build checks run in CI and their actual results are reported.
- No production deployment or destructive data operation occurs without explicit approval.

## 10. Scope and limitations of this audit

This is an initial source-level audit based on the repository tree, package manifest, Prisma schema and representative API/sender implementations. It does not claim that a build or tests were executed. Runtime compatibility and complete UI/API contract verification remain implementation-phase tasks.

## Current implementation status (2026-12-22)

Implemented on `feat/cloudflare-firebase-rtdb-migration`:
- Firebase Google and Email/Password sign-in UI; browser API calls attach Firebase ID tokens.
- Cryptographic Firebase ID-token verification with Google Secure Token JWKs and a strict administrator allowlist.
- RTDB-backed group, image, settings, send-job, history, activity and statistics routes; the old placeholder `/api/init` behavior is disabled.
- R2-backed image upload, deletion and signed media delivery.
- AES-GCM encryption for the Telegram bot token.
- Telegram Bot API `fetch` integration for bot validation, group tests and recent-chat discovery.
- Cloudflare Queue producer and a separate consumer Worker for individual photo and media-group sends, retry, cancellation checks and job state updates.
- OpenNext/Wrangler configurations and GitHub Actions validation/deployment workflows.

Still outstanding before production:
- Run and fix lint, TypeScript and OpenNext build checks to green on the latest branch head.
- Create the R2 bucket and both Queues; configure Cloudflare Worker secrets and deploy both Workers.
- Apply and verify `database.rules.json` in Firebase RTDB.
- Supply Firebase Web App public config to the deployment environment.
- Test end-to-end on a staging project, including Telegram send, album, retry, cancel and media access.
- Import existing PostgreSQL records/media if they must be retained. No production database data has been copied or deleted.
- Browser-side image processing now creates 300×300 JPEG thumbnails and records original dimensions; both original and thumbnail objects are stored in R2.

The feature branch is not a production-ready replacement until the outstanding items pass. Keep the Vercel deployment and original PostgreSQL data intact during validation.
