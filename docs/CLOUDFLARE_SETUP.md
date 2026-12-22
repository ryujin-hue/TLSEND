# TLSEND Cloudflare + Firebase deployment setup

This migration uses Next.js 15 with OpenNext on Cloudflare Workers, Firebase Authentication and Realtime Database, R2 for media, and Cloudflare Queues for sending.

## Cloudflare resources

Create these resources in the same Cloudflare account before deployment:

- R2 bucket: `tlsend-media`
- Queue: `tlsend-send-jobs`
- Queue dead-letter queue: `tlsend-send-jobs-dlq`

The main Worker is configured by `wrangler.jsonc`. The independent Queue consumer is configured by `wrangler.queue.jsonc`.

## Firebase web app configuration

In Firebase Console → Project settings → General → Your apps, register or select a Web app and copy its Firebase web configuration. These values are public app configuration, not private credentials.

Set these as build environment variables in GitHub Actions (or the deployment environment):

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` (normally `tlsend.firebaseapp.com`)
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID=tlsend`

Keep Email/Password and Google providers enabled for the existing administrator account. Do not create a second administrator.

## Firebase Realtime Database rules

Review `database.rules.json`, then apply it to the `tlsend` Realtime Database. These rules deny access by default and only permit the verified, allowlisted administrator UID to access the application data paths.

The application will not bootstrap the admin record until the rules are active. The login verification endpoint writes only the verified admin record and preserves its original `createdAt`.

Do not replace these rules with public read/write rules.

## Worker secrets

Configure the following Cloudflare Worker secrets. Do not commit their values to Git:

Main Worker (`tlsend`):
- `TELEGRAM_TOKEN_ENCRYPTION_KEY`: base64 encoding of exactly 32 cryptographically random bytes.
- `MEDIA_URL_SIGNING_KEY`: a separate long random signing secret.

Queue consumer (`tlsend-queue-consumer`):
- `FIREBASE_SERVICE_ACCOUNT_JSON`: Firebase service account JSON stored as a Cloudflare secret, never as a repository file.
- `TELEGRAM_TOKEN_ENCRYPTION_KEY`: the exact same base64 key configured on the main Worker.

The service account is used only by the trusted queue consumer to update job state after the browser's Firebase ID token expires. Restrict the service account to the Firebase project and rotate it if it is ever exposed.

## Deploy

The app requires both Workers to be deployed:

1. Build and deploy the main Worker using `npm run deploy:cloudflare`.
2. Deploy the Queue consumer using `npx wrangler deploy --config wrangler.queue.jsonc`.
3. Confirm the main Worker has the `MEDIA_BUCKET` R2 binding and `SEND_QUEUE` producer binding.
4. Confirm the queue consumer has the same R2 bucket and is subscribed to `tlsend-send-jobs`.
5. Set the secrets above on their respective Workers.
6. Verify Firebase login, image upload, image retrieval, group CRUD, bot validation, one-image send, album send, retry, cancellation, history export and dashboard statistics.

## Current boundaries

- Existing Vercel deployment and original PostgreSQL data are not deleted or modified.
- This repository does not copy historical PostgreSQL records into Firebase. A separate export/import migration with record counts and checksums is still required if existing production data must be retained.
- Cloudflare resources, Firebase rules and secrets are not changed by GitHub commits. They must be configured in the respective dashboards or through authenticated deployment tooling.
- Do not switch the production domain until both Workers and the Firebase rules/secrets have been validated.

## GitHub Actions configuration for phone-friendly deployment

The repository includes a manual workflow named **Deploy TLSEND to Cloudflare Workers**. Before running it, configure these GitHub repository settings:

Repository → Settings → Secrets and variables → Actions → Secrets:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `MEDIA_URL_SIGNING_KEY`
- `TELEGRAM_TOKEN_ENCRYPTION_KEY`
- `FIREBASE_SERVICE_ACCOUNT_JSON`

Repository → Settings → Secrets and variables → Actions → Variables:
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`

The Cloudflare API token needs permission to deploy Workers, manage Worker secrets, bind R2 and Queues, and access the selected account. Never paste any of these secret values into chat or commit them to GitHub files.

After the R2 bucket, queues, Firebase web app configuration and RTDB rules are ready, open the repository's Actions tab, select **Deploy TLSEND to Cloudflare Workers**, and run the workflow manually. The workflow deploys the app and queue consumer, then applies the encrypted Worker secrets.
