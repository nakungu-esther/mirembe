# Mirembe API

REST API for Mirembe, a community social-support coordination platform.
Built with Express 5, TypeScript, Prisma and PostgreSQL.

## Quick start (local)

You need Node 20 or later and Docker. Docker runs the local database.

```bash
docker compose up -d               # Postgres on localhost:5433
cp .env.example .env               # then edit DATABASE_URL, DIRECT_URL and JWT_ACCESS_SECRET
npm install
npm run db:deploy                  # apply migrations
npm run db:seed                    # creates the initial Super Admin only (see below)
npm run dev                        # http://localhost:5000, docs at http://localhost:5000/api/docs
```

For local Docker, use this for both `DATABASE_URL` and `DIRECT_URL`:
`postgresql://mirembe:mirembe@localhost:5433/mirembe_dev`

### Initial administrator (the only seeded record)

The seed creates one account: the Platform Super Admin (the `ADMIN` role, with every administration
permission). It creates **no** organisations, reports, support requests, referrals, interventions,
services, notifications or statistics. Those exist only once real people register and use the
platform, so a new database shows zero counts and empty states everywhere.

1. In `.env`, set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` (8–128 characters, with a letter
   and a number). Optionally set `SUPER_ADMIN_NAME`. Do not commit these values.
2. Run `npm run db:seed`. It stops without changing anything if either variable is missing or invalid.
3. Sign in at `/login`, then change the password under **Settings**.

Running the seed again is safe: if the account exists, it is left untouched and its password is not
reset. The seed refuses to reuse an email that belongs to an organisation's account.

NGOs, CBOs and rehabilitation centres register themselves from `/register` and are verified by the
administrator.

## Using Neon

1. Create a Neon project and a database.
2. Put the **pooled** connection string in `DATABASE_URL` and the **direct** one in `DIRECT_URL`. Both must end in `?sslmode=require`.
3. Run `npm run db:deploy`. Migrations always go through `DIRECT_URL`.
4. Set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD`, then run `npm run db:seed` to create the initial administrator. It adds nothing else.

## Tests

The tests use a separate database. In `.env.test`, `DATABASE_URL` must name a database containing `_test`. The suite refuses to run otherwise, because it empties every table.

```bash
npm test
```

The suite covers:

- public submission and reference numbers, including under concurrency
- limited public tracking
- admin review and assignment
- CBO verification
- support request creation
- multi-NGO dispatch, including duplicate prevention, atomicity and concurrent dispatch
- independent NGO responses
- NGO and CBO data isolation
- intervention progress
- outcome confirmation
- every "No Request Left Behind" path
- login, refresh-token rotation and reuse detection, logout and deactivation
- role permissions

## Structure

```
prisma/          schema.prisma, migrations, seed.ts (Super Admin only) and seedAdmin.ts
src/
  config/        environment validation (Zod)
  routes/        URL -> middleware -> controller
  controllers/   thin: parse input, call a service, send the response
  services/      business rules and database access
  validators/    Zod schemas (also used to generate the OpenAPI document)
  middleware/    auth, role and organisation guards, rate limits, error handler
  docs/          OpenAPI document served at /api/docs
tests/           Vitest and Supertest
```

## Key rules

- **Reports.** A report goes SUBMITTED → UNDER_REVIEW → ASSIGNED. It must be reviewed before it can be assigned, and only to a verified CBO.
- **Verification.** The assigned CBO records verifications, and all of them are kept as history. Only a VERIFIED result unlocks creating a support request. Each report can have one support request.
- **Dispatch.** `POST /cbo/support-requests/:id/referrals` creates one referral per NGO in a single transaction.
  - If any NGO in the call has already been referred, the whole call fails with 409 and nothing is created.
  - The database also enforces this with a unique key on (supportRequestId, ngoId).
- **NGO responses.** Each NGO's answer changes only its own referral. The request's status is a summary of all of them, worked out in `src/services/requestStatus.ts`.
- **No Request Left Behind.** A request becomes UNRESOLVED when:
  - every NGO has declined, or
  - the response window passes with no acceptance (checked every 10 minutes and when dashboards load), or
  - every accepted intervention was unsuccessful.

  When that happens, the CBO and administrators are notified. Only an administrator can escalate, and can refer more NGOs while doing so. A request is never closed automatically.
- **Resolution.** Only the CBO can mark a request RESOLVED, and only after at least one intervention is COMPLETED.
- **Privacy.**
  - NGOs only ever see referrals addressed to them, and never the reporter's identity or contact details.
  - Public tracking returns only a plain-language stage, the category and the district.
- **Authentication.**
  - Access tokens last 15 minutes and carry only the user id.
  - Role and organisation are re-read from the database on every request.
  - The refresh token is an HttpOnly cookie, rotated on each use. Replaying an old refresh token revokes the whole session.
