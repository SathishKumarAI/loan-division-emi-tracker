# Deploying

Two things can be deployed, and they are independent. Read the first section
unless you specifically need the second.

| You want | Deploy | Stores personal data? |
|---|---|---|
| The app, for anyone to use | `dist/` on any static host | No — nothing leaves the browser |
| Cross-device sync + Claude PDF analysis | The FastAPI backend, for yourself | Yes — read the whole of §2 |

## 1. The app — static, no server, no account

The calculator is the product and it is entirely client-side: the engine, the
schedule, the exports and the PDF import all run in the browser. There is no
sign-up, no session, no database, and no personal data on any disk you control.

```bash
npm ci
npm run build          # → dist/
```

Point any static host at `dist/`. On Cloudflare Pages / Netlify / Vercel:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Output directory | `dist` |
| Node version | 24 |

`public/_redirects` already maps every path to `index.html`, so a hard refresh
on a shared link loads the app rather than a 404.

### What the build produces

- A precached service worker (`dist/sw.js`, 67 entries ≈ 2.9 MB) — the app is
  installable and runs with no network, including the PDF import.
- Route-level code splitting: the first paint pulls ~280 kB, and the heavy
  chunks (`xlsx`, `jspdf`, `pdf.js`, Recharts) download only when the page that
  needs them is opened.

### Why there is no accounts version of this

Storing someone's loan schedule on a server makes you a data fiduciary under
India's DPDP Act: consent, purpose limitation, deletion on request, breach
notification. None of that buys the user anything the local-first app does not
already do, and a backup file moves data between devices perfectly well. Ship
the static app; add the server only for people who ask for sync and understand
that they are running it.

## 2. The backend — only if you run it for yourself

```bash
cp .env.example .env
# REQUIRED before the backend will store anything:
echo "API_TOKENS=$(openssl rand -hex 24)" >> .env
docker compose up -d --build
```

### The rules this backend enforces

- **No `API_TOKENS` means storage is off, not open.** Every data route answers
  `503`. This is deliberate: the failure mode of the alternative is that one
  forgotten environment variable publishes every dataset, and a peer-IP check
  cannot save you — behind Docker's port forward or any reverse proxy, every
  request already looks local.
- **A token is an identity.** Rows are keyed by `sha256(token)[:32]`, and every
  query filters on it. Another owner's dataset id returns `404`, never `403` —
  a `403` would confirm the row exists.
- **The AI endpoint is metered**, `AI_RATE_LIMIT` calls per token per hour
  (default 20). Each call is a Claude request over the PDF text plus one image
  per page; unmetered, one token is an unbounded bill.
- **Port 8000 is bound to `127.0.0.1`** in `docker-compose.yml`.

### Exposing it beyond the machine

Only with all four:

1. `API_TOKENS` set, one distinct token per person.
2. TLS in front (Caddy or nginx) — a bearer token over plain HTTP is a
   plaintext credential on the wire.
3. `CORS_ORIGINS` narrowed to the origin the app is actually served from.
4. `AI_MODE=anthropic_api` with `ANTHROPIC_API_KEY`. **`AI_MODE=claude_cli`
   cannot work on a server** — it reuses the host's `~/.claude` login, which
   exists on your laptop and nowhere else.

Then change the port line to `"8000:8000"` and put the proxy in front.

### Revoking access

Remove the token from `API_TOKENS` and restart. That person's rows stay in the
database, unreadable, keyed by a hash nobody can now produce. To delete them:

```sql
DELETE FROM datasets WHERE owner = '<sha256 of the token, first 32 hex chars>';
```

### Upgrading a database from before ownership existed

`init_db()` adds the `owner` column with a default of `local` and backfills
nothing else, so old rows are attributed to `local` — an owner no live token
can produce. They are safe but invisible. To hand them to the first token:

```sql
UPDATE datasets SET owner = '<that token''s owner hash>' WHERE owner = 'local';
```

## 3. Before the first public deploy

- [ ] `npm ci && npm run lint && npx tsc -b --noEmit && npm test && npm run build` all green (CI runs exactly this)
- [ ] Open **Your data → Download backup**, clear site data, restore it, and check the totals match
- [ ] Install the PWA, go offline, confirm the Dashboard and Schedule still compute
- [ ] Confirm no real loan figures anywhere in the diff — this repo is public
- [ ] Decide the domain, then set `VITE_API_URL` only if a backend exists
