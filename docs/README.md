# Overcare IVF

Multi-hospital IVF clinic management platform built with Next.js 16. Each hospital (tenant) has its own staff, patients, lab, billing, wallet and audit trail. The platform owner manages subscriptions, invoices and support from a separate console.

The data is stored in **PostgreSQL** behind a server API:

- Every write is validated against the same Zod schemas the UI uses, checked against the signed-in user's role, stamped with who changed it, and written to the database.
- Open browsers pick up other users' changes within about 5 seconds.

## Architecture in one paragraph

The browser keeps a working copy of the signed-in hospital's data in Zustand stores, so screens stay fast. A sync layer (`lib/sync/client.ts`) handles traffic with the server:

- It loads each store from `GET /api/data/[store]` after sign-in.
- It sends only the records that changed to `POST /api/data/[store]`, debounced, with retry and backoff.
- It polls `GET /api/sync` for records changed by other users.

On the server (`server/`), each record is one row in the `records` table (`hospital, store, collection, id, data jsonb, rev, updated_by, …`), scoped by hospital and protected by an httpOnly session cookie. Passwords are hashed with scrypt, and an account locks for 15 minutes after 5 failed attempts.

## Running it locally

Requirements: Node 20+ (tested on 24), pnpm 10+, Docker Desktop.

```bash
pnpm install
cp .env.example .env      # adjust passwords if you like
pnpm db:up                # PostgreSQL 17 in Docker on port 5434
pnpm db:seed              # migrations + all hospitals + platform data (about 60k records, ~1 min)
pnpm dev                  # http://localhost:3000
```

`pnpm db:seed` rebuilds everything from scratch. Use `pnpm db:seed --only=medicare` to reseed one hospital, or `--if-empty` to seed only a fresh database. After seeding it writes **`seed-accounts.local.txt`** (git-ignored), which lists every staff account with its hospital and role.

## Hospitals

| Hospital                  | Sign-in link  | Live since | Plan         | Staff e-mail domain     |
| ------------------------- | ------------- | ---------- | ------------ | ----------------------- |
| Redeemer's Health Village | `/h/rhv`      | Jan 2024   | Enterprise   | `@rhvivf.ng`            |
| Medicare Hospital         | `/h/medicare` | Dec 2022   | Professional | `@medicarehospital.ng`  |
| Lagoon Fertility Centre   | `/h/lagoon`   | Jun 2023   | Professional | `@lagoonfertility.ng`   |

`/login` also works: the hospital is worked out from the staff e-mail.

Each hospital has a complete history from its go-live date to today:

- registrations, IUI, IVF/ICSI and FET cycles with outcomes;
- lab and embryology records, cryostorage and pharmacy;
- invoices, payments and HMO claims, with prices rising year on year;
- waiting lists, staff requests and audit logs.

Volumes grow over time as each clinic gets established.

## Accounts

- **Staff:** every seeded staff account starts with the password in `STAFF_INITIAL_PASSWORD` (default `Welcome@2026`). Each user should change it under _My profile & password_. An administrator can issue a one-time temporary password from Admin → Users → _Reset password_, and the user must change it at the next sign-in.
- **Hospital administrators:**
  - RHV: `olumide.akinwale@rhvivf.ng`
  - Medicare: `kayode.fashanu@medicarehospital.ng`
  - Lagoon: `adaeze.uba@lagoonfertility.ng`
- **Platform owner (super admin):** `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` (defaults `admin@admin.com` / `Platform@2026`). This account signs in on the normal login page and lands on `/platform`. **Change both before going live.**
- **New hospitals:** onboard them from the platform console (_Onboard hospital_). The new administrator's one-time password is shown once.
- **2-step verification:** set `TWO_FACTOR_CODE` to turn it on for doctors, accountants and admins. It is a fixed code until an SMS or e-mail OTP provider is connected.

## Keeping the data current

Seeded activity is anchored to the day it was seeded. Run this once a day (cron or a scheduled task), for example at 00:05:

```bash
pnpm db:roll-forward
```

It moves seeded dates forward by the days since the last run, so today's waiting list, scans and due payments stay current. Records that users created themselves are never touched.

## Deploying

### Docker (any VPS: DigitalOcean, Hetzner, AWS Lightsail, …)

```bash
POSTGRES_PASSWORD='<strong password>' SUPER_ADMIN_PASSWORD='<strong password>' \
  docker compose --profile app up -d --build
```

This starts PostgreSQL and the app on port 3000. On first start the container runs migrations and seeds the database. Restarts never reseed.

Put a reverse proxy with HTTPS in front of it, such as Caddy, nginx with certbot, or Cloudflare. Then set `INSECURE_COOKIES=false` so session cookies are marked Secure.

### Managed hosting (for example Vercel or Render with Neon or Supabase Postgres)

1. Create a Postgres database and copy its connection string.
2. Set these environment variables:
   - `DATABASE_URL`
   - `DATABASE_SSL=true`
   - `NEXT_PUBLIC_DATA_MODE=server`
   - `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`
   - `STAFF_INITIAL_PASSWORD`
3. From your machine, with `DATABASE_URL` pointing at the new database, run `pnpm db:seed` once.
4. Deploy. The build command is `pnpm build`; the start command is `pnpm start`.
5. Schedule `pnpm db:roll-forward` daily, using a cron job on the host or a GitHub Actions schedule.

## Scripts

| Command                | What it does                                                         |
| ---------------------- | -------------------------------------------------------------------- |
| `pnpm dev`             | Development server                                                   |
| `pnpm build` / `start` | Production build and server                                          |
| `pnpm db:up` / `down`  | Start / stop the local PostgreSQL container                          |
| `pnpm db:migrate`      | Apply pending SQL migrations (`db/migrations`)                       |
| `pnpm db:seed`         | Migrate and (re)seed all hospitals and the platform                  |
| `pnpm db:roll-forward` | Shift seeded dates forward to today                                  |
| `pnpm db:verify`       | Validate every stored record against its schema and print summaries  |
| `pnpm typecheck`       | `tsc --noEmit`                                                       |
| `pnpm lint`            | ESLint                                                               |
| `pnpm test`            | Vitest unit tests (run in browser-only mode, no database needed)     |

## Known limitations

- The lab witness PIN is a fixed value (`4321`). Give each embryologist a personal PIN before clinical use.
- Paystack payments, WhatsApp and SMS notifications, and the AI assistant run in simulated mode until real API keys and providers are configured. See [PLATFORM-AND-ACCOUNTS.md](PLATFORM-AND-ACCOUNTS.md).
- 2-step verification uses a fixed code until an OTP provider is connected.

## Further reading

- [PLATFORM-AND-ACCOUNTS.md](PLATFORM-AND-ACCOUNTS.md): hospitals, family accounts, payments, subscriptions, going live
- [ARCHITECTURE.md](ARCHITECTURE.md): how the app is put together
- [DECISIONS.md](DECISIONS.md): design choices
- [DATA-DICTIONARY.md](DATA-DICTIONARY.md): every entity and field
