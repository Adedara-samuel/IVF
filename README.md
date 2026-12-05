# Overcare IVF

Multi-hospital IVF clinic management platform (Next.js 16, TypeScript, PostgreSQL). Covers registration, cycles, lab and embryology, cryostorage, pharmacy, billing, HMO claims, wallets and a platform console for subscriptions.

```bash
pnpm install
cp .env.example .env
pnpm db:up && pnpm db:seed   # PostgreSQL in Docker + data for all hospitals
pnpm dev                     # http://localhost:3000
```

Staff accounts are listed in `seed-accounts.local.txt` after seeding. Setup, accounts, deployment and the daily roll-forward job are covered in [docs/README.md](docs/README.md).

Documentation: [docs/README.md](docs/README.md) · [Platform & accounts](docs/PLATFORM-AND-ACCOUNTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Data dictionary](docs/DATA-DICTIONARY.md)
