# TLSEND Firebase RTDB Schema Design

**Status:** Partially implemented in the migration branch. Not deployed and not applied to live data.
**Project:** `tlsend`
**Database URL:** `https://tlsend-default-rtdb.asia-southeast1.firebasedatabase.app`

## Design goals

- Preserve the current User, Group, Image, SendJob and SendRecord relationships.
- Scope every application record to the single authorized administrator.
- Use stable IDs and denormalized lookup fields suitable for RTDB.
- Avoid large unbounded lists and array-based relationships.
- Keep binary media in Cloudflare R2, not RTDB.
- Keep secrets out of ordinary application records.
- Support pagination, cancellation, retries and idempotent queue processing.

## Proposed root layout

```json
{
  "schemaVersion": 1,
  "admins": {
    "{firebaseUid}": {
      "email": "admin@example.com",
      "emailVerified": true,
      "createdAt": 0,
      "updatedAt": 0
    }
  },
  "settings": {
    "{firebaseUid}": {
      "name": "Admin",
      "telegramId": "",
      "botTokenCiphertext": "",
      "botTokenIv": "",
      "botTokenKeyVersion": 1,
      "defaults": {
        "sendDelayMs": 1000,
        "albumEnabled": true
      },
      "updatedAt": 0
    }
  },
  "groups": {
    "{firebaseUid}": {
      "{groupId}": {
        "chatId": "",
        "title": "",
        "type": "group",
        "active": true,
        "testStatus": "unknown",
        "createdAt": 0,
        "updatedAt": 0
      }
    }
  },
  "images": {
    "{firebaseUid}": {
      "{imageId}": {
        "objectKey": "adminUid/images/imageId/original",
        "thumbnailObjectKey": "adminUid/images/imageId/thumbnail",
        "filename": "",
        "mimeType": "image/jpeg",
        "sizeBytes": 0,
        "width": 0,
        "height": 0,
        "caption": "",
        "status": "ready",
        "createdAt": 0,
        "updatedAt": 0
      }
    }
  },
  "sendJobs": {
    "{firebaseUid}": {
      "{jobId}": {
        "status": "queued",
        "total": 0,
        "completed": 0,
        "failed": 0,
        "delayMs": 1000,
        "albumEnabled": true,
        "caption": "",
        "createdAt": 0,
        "startedAt": null,
        "completedAt": null,
        "cancelRequestedAt": null
      }
    }
  },
  "sendRecords": {
    "{firebaseUid}": {
      "{jobId}": {
        "{recordId}": {
          "groupId": "",
          "imageId": "",
          "status": "pending",
          "telegramMessageId": null,
          "errorCode": null,
          "errorMessage": null,
          "attemptCount": 0,
          "createdAt": 0,
          "updatedAt": 0
        }
      }
    }
  },
  "history": {
    "{firebaseUid}": {
      "{historyId}": {
        "jobId": "",
        "status": "",
        "summary": "",
        "createdAt": 0
      }
    }
  },
  "activity": {
    "{firebaseUid}": {
      "{activityId}": {
        "type": "",
        "message": "",
        "createdAt": 0
      }
    }
  },
  "queueOutbox": {
    "{firebaseUid}": {
      "{jobId}": {
        "state": "pending",
        "createdAt": 0,
        "publishedAt": null
      }
    }
  }
}
```

The example values above are illustrative schema shapes, not live data and not a seed to import.

## Data ownership and indexing

- Every top-level collection except `schemaVersion` is keyed by Firebase UID.
- Never accept an arbitrary UID from the browser as authority; derive it from the verified ID token.
- Use generated opaque IDs for groups, images, jobs, records, history and activity.
- Query one administrator's collection at a time.
- Add RTDB `.indexOn` rules for fields actually used by `orderByChild`, such as `createdAt`, `status`, `active` and `chatId`. Finalize indexes after mapping the actual UI queries.
- Use cursor-style pagination based on ordered values and stable IDs; do not download an entire history or image collection.
- RTDB has no relational joins or compound indexes. Keep required display fields denormalized and update related records with atomic multi-location updates where appropriate.

## Secret handling

The Telegram bot token must never be returned by settings GET endpoints or written to logs. Preferred design: encrypt it with AES-GCM in the Worker using a dedicated Cloudflare secret key, store only ciphertext, IV and key version in RTDB, and decrypt only inside the Worker immediately before Telegram API calls. Keep key rotation/versioning documented. Do not store the encryption key in RTDB, GitHub or browser code.

Firebase service credentials, Cloudflare API tokens and R2 credentials must never be committed.

## Queue and idempotency model

- Queue messages contain only `uid`, `jobId`, schema version and a unique dispatch ID; no bot token or media bytes.
- Treat Cloudflare Queue delivery as at-least-once.
- Before sending each record, atomically claim a pending record with a lease/claim token and expiry.
- Persist a deterministic idempotency key per record/attempt and a state transition before/after external calls. Since Telegram send methods do not provide a general idempotency key, document the narrow crash window between Telegram accepting a send and the result being persisted; do not promise exactly-once delivery.
- Check cancellation between records and album groups.
- Bound retries, honor Telegram 429 `retry_after`, and move exhausted records to failed/dead-letter handling.
- Use an outbox/dispatcher or another recoverable enqueue protocol so a database write cannot silently lose a queue dispatch.

## Migration mapping

| Existing Prisma model | RTDB path |
|---|---|
| User | `admins/{uid}` and `settings/{uid}` |
| Group | `groups/{uid}/{groupId}` |
| Image | `images/{uid}/{imageId}` |
| SendJob | `sendJobs/{uid}/{jobId}` |
| SendRecord | `sendRecords/{uid}/{jobId}/{recordId}` |
| History | `history/{uid}/{historyId}` |
| Activity log | `activity/{uid}/{activityId}` |

## Required validation before implementation

1. Map every existing Prisma field and nullable/default behavior to the proposed records.
2. Map all 26 API handlers to exact RTDB reads/writes and query patterns.
3. Confirm maximum expected collection sizes and pagination behavior.
4. Define RTDB indexes from actual queries.
5. Define atomic multi-path updates and queue state transitions.
6. Build export/import tooling with dry-run, counts, checksums and rollback plan.
7. Test against a separate Firebase staging project before touching production data.

## Explicit non-actions

This document does not create database records, deploy rules, migrate data, configure R2/Queues, or change production.

## Fields currently written by the migration branch

The running code uses the following concrete field names (the illustrative proposal above is not an import template):

- `admins/{uid}`: `email`, `emailVerified`, `createdAt`, `updatedAt`.
- `settings/{uid}`: `name`, `telegramId`, `botTokenCiphertext`, `botTokenIv`, `botTokenKeyVersion`, `updatedAt`.
- `groups/{uid}/{groupId}`: `id`, `title`, `chatId`, `type`, `isActive`, `testStatus`, `testMessage`, `createdAt`, `updatedAt`.
- `images/{uid}/{imageId}`: `id`, `objectKey`, `fileName`, `fileSize`, `mimeType`, `width`, `height`, `status`, `caption`, `createdAt`, `updatedAt`. Original bytes are in R2. Thumbnail derivatives are not yet generated.
- `sendJobs/{uid}/{jobId}`: `id`, `status`, `totalSends`, `completedSends`, `failedSends`, `delayMs`, `sendAsAlbum`, `albumSize`, `caption`, `createdAt`, `startedAt`, `completedAt`, `updatedAt`.
- `sendRecords/{uid}/{jobId}/{recordId}`: `id`, `jobId`, `imageId`, `groupId`, `status`, `telegramMsgId`, `errorMessage`, `retryCount`, `sentAt`, `createdAt`, `updatedAt`.

The Queue consumer uses a Firebase service-account OAuth access token and enforces the configured administrator UID itself. That privileged credential is a Cloudflare Worker secret, not a repository file. Because service-account access bypasses RTDB rules, only the trusted consumer code may use it.
