# Deployment

Every push to `main` runs `.github/workflows/ci.yml`: it tests everything, deploys the backend, then the web app.
Pull requests only run the tests.

| Part | Where | Source |
| --- | --- | --- |
| Web app | GitHub Pages, <https://eyalfink.github.io/simple-shopping-list/> | `src` |
| Database, live sync, images | Supabase project `gdicvwthvyzvuekmeyhl` (free plan) | `supabase/migrations` |
| Sign-in settings | same project | `supabase/config.toml` |
| MCP server for AI agents | same project, Edge Function `mcp` | `supabase/functions/mcp` |

Change these in the repository, not in the Supabase dashboard: the next deploy overwrites every setting that
`config.toml` declares. Never edit a migration that was already deployed; add a new file instead.

## One-time setup

1. **GitHub Pages:** in the repository, set **Settings → Pages → Source** to **GitHub Actions**.
2. **Supabase token:** create one under [Account → Access Tokens](https://supabase.com/dashboard/account/tokens),
   limited to this project, with these permissions:
   - **Read-write:** Database, Edge Functions, Auth config, Database config, Data API config, Storage config,
     Network restrictions, SSL config, Database webhooks config, Project admin/settings
   - **Read:** Projects, Add-ons, Realtime config, Pooling config

   These come from the PERMISSIONS section of `npx supabase <command> --help`; the dashboard may word them
   slightly differently. If a deploy fails with a permission error, the message names the missing one.
3. **GitHub secret:** save the token under **Settings → Secrets and variables → Actions** as
   `SUPABASE_ACCESS_TOKEN`. Do not commit it or paste it in a chat.

### Optional: Google sign-in

Enable the Google provider in Supabase with an OAuth client from Google Cloud, and add `VITE_GOOGLE_LOGIN=true`
to `.env.production`.

## Connecting an AI agent

Settings in the app shows the MCP address (`https://gdicvwthvyzvuekmeyhl.supabase.co/functions/v1/mcp`). Add it as a
custom connector in Claude, sign in, and approve. The agent acts as that user and can only reach their household.

## Good to know

- Supabase pauses free projects after a week without activity. Nothing is lost; restore the project from the
  dashboard.
- Forgotten passwords have to be reset by the project owner in the Supabase dashboard, unless custom SMTP or Google sign-in is set up.
- Anyone can open an account, but sees nothing without an invite. To close registration once everyone has
  joined, set `enable_signup = false` under `[remotes.production.auth]` in `supabase/config.toml`.

## Local development

Needs Node 22 and Docker.

```bash
npm install
npx supabase start
```

Put the printed `API_URL` and `PUBLISHABLE_KEY` in `.env.local` under the names above, then:

```bash
npm run dev
```

`npm test` runs the unit tests and `npm run test:integration` tests access rules, invites and the MCP server
against the local stack.
