# Deploying on Vercel (frontend + backend) with Neon Postgres

Vercel runs the whole app: the pages and the `/api` backend, which become Vercel functions. The database is a **Neon Postgres** database created from Vercel's Storage tab, so it is billed and managed in the same Vercel account. Target address: **https://ivf.sapoktech.xyz**.

Already set up in the repository:

- `vercel.json`: pnpm build, functions in London (`lhr1`), and a daily cron at 00:05 Lagos time that keeps the seeded dates current.
- `server/db.ts`: a small connection pool per function, plus support for Neon's pooled URL.
- `/api/cron/roll-forward`: the cron endpoint, protected by `CRON_SECRET`.

> **Plan:** Vercel's free Hobby plan is for non-commercial use only. For a product used by hospitals, use **Vercel Pro** (about $20 a month). Neon's free tier (0.5 GB) holds the current data (about 90k records), and the paid tier starts at about $19 a month.

## 1. Push the code to GitHub

Commit and push the `IVF` folder to `github.com/Adedara-samuel/IVF`. `.env` and `seed-accounts.local.txt` are git-ignored and stay on your PC.

## 2. Create the Vercel project

1. Go to https://vercel.com/new and **import** the `IVF` repository.
2. The framework is detected as Next.js; leave the build settings as they are.
3. Click **Deploy**. The first deployment builds, but it can't sign anyone in until the database exists. That's expected.

## 3. Create the database

1. Open the project, then **Storage → Create Database → Neon (Serverless Postgres)**.
2. Choose **Region: Europe West 2 (London)** to match the functions' region.
3. **Connect** it to the project for all environments. Vercel then adds `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and related variables automatically.

## 4. Add the cron secret

Go to **Project → Settings → Environment Variables** and add:

| Name          | Value                                                                      |
| ------------- | -------------------------------------------------------------------------- |
| `CRON_SECRET` | A long random string, e.g. from https://1password.com/password-generator    |

Nothing else is needed on Vercel. Optional: `TWO_FACTOR_CODE` turns on 2-step verification, and `SESSION_HOURS` (default 12) sets how long a sign-in lasts.

## 5. Load the data, once, from your PC

1. In Vercel, open **Storage → your database → .env.local tab** and copy the value of `DATABASE_URL_UNPOOLED`. Use the unpooled URL here: seeding runs long transactions.
2. In PowerShell, in the `IVF` folder, run the following. Choose your own admin email and passwords here, because these become the real logins.

```powershell
$env:DATABASE_URL = "postgresql://...neon.tech/neondb?sslmode=require"   # the UNPOOLED url
$env:SUPER_ADMIN_EMAIL = "you@sapoktech.xyz"
$env:SUPER_ADMIN_PASSWORD = "<strong password for the platform console>"
$env:STAFF_INITIAL_PASSWORD = "<first password for every staff account>"
pnpm db:seed
```

It takes a few minutes over the internet. When it finishes, `seed-accounts.local.txt` lists every staff login. Close that PowerShell window afterwards so the variables are cleared.

## 6. Redeploy

Go to **Deployments**, open the latest deployment, then **⋯ → Redeploy**. This picks up the database variables. Open the `*.vercel.app` URL and sign in.

## 7. Add your subdomain

1. Go to **Project → Settings → Domains → Add** and enter `ivf.sapoktech.xyz`.
2. Vercel shows a DNS record to create. Add it wherever `sapoktech.xyz`'s DNS is managed. It is usually:

| Type  | Name  | Value                              |
| ----- | ----- | ---------------------------------- |
| CNAME | `ivf` | `cname.vercel-dns.com` (use the exact value Vercel shows) |

3. On Cloudflare, set the record to **DNS only** (grey cloud).
4. Within a few minutes the domain turns green and HTTPS is issued automatically.

Sign-in links:

- Hospitals: `https://ivf.sapoktech.xyz/h/rhv`, `/h/medicare` and `/h/lagoon`.
- Platform console: `https://ivf.sapoktech.xyz/platform`.

## After going live

- **Updates:** every push to `main` deploys automatically. Pull requests get preview URLs.
- **Cron:** check it under **Project → Settings → Cron Jobs**. You can also trigger it there by hand.
- **Logs:** see **Project → Logs** for function errors.
- **Backups:** Neon keeps point-in-time history (restore under Neon console → Branches/Restore). For an extra copy, run this from your PC: `pg_dump "<unpooled url>" > ivf-backup.sql`.
- **Reseeding:** never run `pnpm db:seed` against the live database again. It replaces all data, including real changes made by staff.
