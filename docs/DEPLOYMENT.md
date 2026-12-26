# Deployment

| Part | Where | Deployed by |
| --- | --- | --- |
| Web app | GitHub Pages | `.github/workflows/ci.yml`, on every push to `main` |
| Database, sign-in, live sync, images | Supabase (free plan) | `supabase/migrations`, through the Supabase MCP server or CLI |
| MCP server for AI agents | Supabase Edge Function `mcp` | `supabase/functions/mcp`, through the Supabase MCP server or CLI |

## First-time setup

1. Create a Supabase project, apply the migration, and deploy the `mcp` function **with JWT verification
   off** (the function checks tokens itself; discovery has to work without one).
2. Commit `.env.production`. Both values are public by design; access is enforced by the row level security
   policies in the migration.

   ```
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

3. In the Supabase dashboard (the Supabase MCP server has no tool for these settings):
   - **Authentication → Sign In / Providers → Email**: turn off **Confirm email**. The built-in mail service
     only delivers to members of the Supabase organization, so other people could never confirm.
   - **Authentication → URL Configuration**: set **Site URL** to `https://eyalfink.github.io/simple-shopping-list`.
   - **Authentication → OAuth Server**: enable it, set the authorization path to `/oauth/consent`, and allow
     dynamic client registration. Agents need this to connect.
   - **JWT signing keys**: check that the current key is asymmetric (ES256 or RS256). The MCP server rejects
     legacy HS256 tokens.
4. In the GitHub repository, set **Settings → Pages → Source** to **GitHub Actions**, then merge to `main`.

### Optional: Google sign-in

Enable the Google provider in Supabase with an OAuth client from Google Cloud, add
`https://eyalfink.github.io/simple-shopping-list/**` to the redirect URLs, and add `VITE_GOOGLE_LOGIN=true` to
`.env.production`.

## Connecting an AI agent

Settings in the app shows the MCP address (`https://<project-ref>.supabase.co/functions/v1/mcp`). Add it as a
custom connector in Claude, sign in, and approve. The agent acts as that user and can only reach their household.

## Good to know

- Supabase pauses free projects after a week without activity. Nothing is lost; restore the project from the
  dashboard.
- Forgotten passwords have to be reset by the project owner in the Supabase dashboard, unless custom SMTP or Google sign-in is set up.
- Anyone can open an account, but sees nothing without an invite. To close registration once everyone has
  joined, turn off **Allow new users to sign up**.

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
