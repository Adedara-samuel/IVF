# Deploying to a public server

The front end and the back end are the same Next.js app: the pages and the `/api` routes ship together. The stack is three containers:

| Container | What it does                                                          |
| --------- | --------------------------------------------------------------------- |
| `caddy`   | Public entry on ports 80/443, automatic HTTPS certificate             |
| `app`     | Next.js (UI + API) on port 3000, reachable only through Caddy         |
| `db`      | PostgreSQL 17, reachable only from `app`, data kept in a Docker volume |

Example address: **https://ivf.sapoktech.xyz**. Hospitals sign in at `/h/rhv`, `/h/medicare`, `/h/lagoon`, and the platform console is at `/platform`.

## 1. Get a server

Any Ubuntu 24.04 VPS with **2 vCPU / 4 GB RAM / 40 GB disk** or more works. Examples: Hetzner CX22, a DigitalOcean 4 GB droplet, AWS Lightsail 4 GB, or Contabo. The image is built on the server, and building Next.js needs about 3 GB of memory. Note the server's public IP.

## 2. Point the subdomain at it

In the DNS settings for `sapoktech.xyz` (at your registrar, or Cloudflare if it manages the domain), add:

| Type | Name  | Value            | TTL  |
| ---- | ----- | ---------------- | ---- |
| A    | `ivf` | `<server IP>`    | Auto |

If you use Cloudflare, set the record to **DNS only** (grey cloud) for the first start, so Caddy can obtain its certificate. You can switch the proxy on afterwards, with SSL mode set to _Full (strict)_.

Check it with `nslookup ivf.sapoktech.xyz`; it should return your server's IP.

## 3. Prepare the server

```bash
ssh root@<server IP>
apt update && apt -y upgrade
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 4. Get the code and configure it

```bash
git clone https://github.com/Adedara-samuel/IVF.git /opt/ivf
cd /opt/ivf/deploy
cp .env.production.example .env
openssl rand -hex 24          # use the output as POSTGRES_PASSWORD
nano .env                     # fill in every value
```

## 5. Start it

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f app
```

The first start builds the image (5–10 minutes), runs the database migrations, and seeds all hospitals with their history (1–2 minutes). Later restarts never reseed. When the log shows `Ready`, open https://ivf.sapoktech.xyz.

To list the staff accounts that were created:

```bash
docker compose -f docker-compose.prod.yml exec app cat seed-accounts.local.txt
```

## 6. Daily jobs (`crontab -e`)

```cron
# move seeded activity dates forward so today's lists stay current
5 0 * * * cd /opt/ivf/deploy && docker compose -f docker-compose.prod.yml exec -T app node_modules/.bin/tsx scripts/roll-forward.ts >> /var/log/ivf-roll.log 2>&1
# nightly database backup, keep 14 days
30 1 * * * mkdir -p /opt/backups && cd /opt/ivf/deploy && docker compose -f docker-compose.prod.yml exec -T db pg_dump -U overcare overcare | gzip > /opt/backups/ivf-$(date +\%F).sql.gz && find /opt/backups -name 'ivf-*.sql.gz' -mtime +14 -delete
```

Copy the backups off the server regularly (for example to S3 or Backblaze), or turn on your provider's snapshot backups.

## Updating to a new version

```bash
cd /opt/ivf && git pull
cd deploy && docker compose -f docker-compose.prod.yml up -d --build
```

Data stays in the `pgdata` volume. **Never** run `docker compose down -v` unless you mean to wipe the database.

## Useful commands

```bash
docker compose -f docker-compose.prod.yml ps                 # status
docker compose -f docker-compose.prod.yml logs --tail 100 app
docker compose -f docker-compose.prod.yml restart app
# restore a backup
gunzip -c /opt/backups/ivf-2026-12-05.sql.gz | docker compose -f docker-compose.prod.yml exec -T db psql -U overcare overcare
```

## Alternative: managed hosting

You can skip running a server by using Vercel for the app and Neon or Supabase for Postgres:

1. Import the GitHub repository into Vercel.
2. Set these environment variables:
   - `DATABASE_URL`
   - `DATABASE_SSL=true`
   - `NEXT_PUBLIC_DATA_MODE=server`
   - `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`
   - `STAFF_INITIAL_PASSWORD`
3. Add the domain `ivf.sapoktech.xyz`. Vercel shows the CNAME record to create.
4. Seed once from your own machine, with `DATABASE_URL` pointing at the managed database: `pnpm db:seed`.
5. Run the roll-forward daily, for example with a GitHub Actions schedule that runs `pnpm db:roll-forward`.
