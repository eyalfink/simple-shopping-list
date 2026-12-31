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

4. **Google sign-in:** in the [Google Cloud console](https://console.cloud.google.com/auth/overview), create a
   project and set up its consent screen (audience: **External**), then **publish the app**; while it is in testing
   only listed test users can sign in. Create an OAuth client of type **Web application** with this authorized
   redirect URI:

   ```
   https://gdicvwthvyzvuekmeyhl.supabase.co/auth/v1/callback
   ```

   Save its ID and secret as the repository secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

## Connecting an AI agent

Settings in the app shows the MCP address (`https://gdicvwthvyzvuekmeyhl.supabase.co/functions/v1/mcp`). Add it as a
custom connector in Claude, sign in, and approve. The agent acts as that user and can only reach their household.

## Good to know

- Supabase pauses free projects after a week without activity. Nothing is lost; restore the project from the
  dashboard.
- Anyone can open an account, but sees nothing without an invite. To close registration once everyone has
  joined, set `enable_signup = false` under `[remotes.production.auth]` in `supabase/config.toml`.

## Local development

Needs Node 22 and Docker.

```bash
npm install
npx supabase start
```

Put the printed `API_URL` and `PUBLISHABLE_KEY` in `.env.local`, with password sign-in because the
local stack has no Google credentials:

```
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_PASSWORD_LOGIN=true
```

Then:

```bash
npm run dev
```

`npm test` runs the unit tests and `npm run test:integration` tests access rules, invites and the MCP server
against the local stack.
