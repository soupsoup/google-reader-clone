# Deployment

Deployment lives in **[deploy/vps/README.md](deploy/vps/README.md)**.

Everything runs on one VPS: nginx serves the Vite build, and PostgreSQL,
PostgREST, Supabase Auth and the feed fetcher run beside it. Vercel and hosted
Supabase are no longer part of this.

Two things that catch people out:

- **`server/fetch-feeds.mjs` is the feed fetcher that runs**, as `foogle.service`.
  `supabase/functions/fetch-feeds/index.ts` is the retired Edge Function version,
  kept for reference; a change to either needs copying into the other.
- **Deploys are automatic.** `foogle-deploy.timer` checks `main` every minute and,
  when it moves, rebuilds and restarts the service. There is no Supabase CLI step,
  and `deploy-edge-function.sh` belongs to the old hosted setup.

This file used to describe deploying the Edge Function to hosted Supabase while
the frontend sat on Vercel. That is why it now only points at the real guide.
