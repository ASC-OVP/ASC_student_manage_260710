# Vercel + Supabase MVP Deployment Checkpoint

This branch was created before the SQLite to Supabase PostgreSQL conversion work.

Baseline:

- Source branch: `main`
- Target deployment branch: `deploy/supabase-vercel-mvp`
- Database conversion target: empty Supabase PostgreSQL database
- Auth environment names remain project-native: `AUTH_SECRET`, `NEXT_PUBLIC_APP_URL`

Notes:

- Secrets must be configured in Vercel/Supabase dashboards and must not be committed.
- Existing local SQLite data is not part of the MVP deployment target.
- OMR uploads currently write files under `public/uploads/omr`; that storage path is not durable on Vercel Functions and needs a storage redesign before production OMR file handling.
