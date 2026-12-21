# CareFund

Private medical-donation tracker for a small donor group. See [PLAN.md](PLAN.md) for the agreed design.

## Setup (local, no Docker)

Requires Node 24+ and PostgreSQL 16 with a `carefund` user owning `carefund_dev` and `carefund_test`.

```bash
cp .env.example .env    # fill in passwords; generate BETTER_AUTH_SECRET with: openssl rand -base64 32
npm install             # also runs `prisma generate`
npm run dev             # http://localhost:3000
```

## Checks

```bash
npm test          # Vitest against carefund_test (refuses any non-*_test database)
npm run lint
npm run typecheck
npm run build
```
