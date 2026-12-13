# Bataar Sanctuary Payments Worker

Source-only Cloudflare Worker for booking requests and QPay payment handling. This export is prepared for review in `Enhktaivan/bataar-sanctuary-new/worker`.

## Contents

- Worker modules and the generated-bundle build script
- Automated test source files with synthetic fixtures
- D1 schema/bootstrap SQL and the existing forward migration scripts
- A sanitized Wrangler configuration template

## Local setup

Install dependencies with `npm install`, then build with `npm run build`. Run the included checks with `npm test` on a Node version that supports `node:sqlite`.

Set QPay and admin credentials through local ignored `.dev.vars` for development or Cloudflare Worker secret bindings. Do not commit secrets or customer booking records. Replace the Wrangler host and D1 placeholders with the target environment's values before any deployment. The config uses the QPay sandbox by default.

`schema.sql` and `bookings.sql` provide bootstrap SQL for a new database. `migrations/` preserves two existing forward scripts: the outbox setup is idempotent, while the pricing change expects an existing `bookings` table without the `pricing` column. These are not an ordered baseline for an empty D1 database; check the target schema and migration history before applying either. This PR does not apply database changes or deploy the Worker.
