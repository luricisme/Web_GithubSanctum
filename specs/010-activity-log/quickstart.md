# Quickstart

```bash
npx vitest run tests/unit/activity tests/integration/activity-read.test.ts
npm run build
E2E_PORT=3101 npx playwright test activity nav --project=w1280 --workers=1
```

By hand: `npm run db:up && npm run dev`, open `/activity` and Setup, Rule sets.
