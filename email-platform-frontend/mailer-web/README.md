# Mailer

Mailer's whole frontend in one Next.js app (App Router, React 19, Tailwind 4):

| Surface | Routes | Indexed |
|---|---|---|
| **Website** (marketing, docs, legal) | `/`, `/features`, `/email-campaigns`, `/integrations/*`, `/email-analytics`, `/domain-verification`, `/pricing`, `/solutions`, `/about`, `/contact`, `/resources`, `/docs`, `/legal/*` | yes, with `sitemap.xml` and JSON-LD |
| **Product**: sign-in, onboarding, customer app | `/login`, `/signup`, `/onboarding`, `/select-org`, `/app/<org>/...` (overview, integrations, domains, senders, contacts, lists, segments, templates, campaigns, analytics, deliverability, sending, billing, team, settings, help), `/design-system` | no |
| **Recipient pages** (no account needed) | `/u/<token>` unsubscribe, preference centre, RFC 8058 one-click | no |
| **Admin console** | `/admin/...` (organizations, reviews, abuse, suppression, providers, billing, audit, security) | no |

`packages/ui` is the shared design system (tokens, components) used by every surface.

## Run

```bash
pnpm install
cp .env.example .env.local
pnpm dev                 # http://localhost:3000
pnpm build && pnpm start
pnpm check               # typecheck + lint + unit tests
```

With `NEXT_PUBLIC_API_MODE=demo` the product and admin console run on in-memory sample data, labelled "Demo" everywhere. Anything that needs a real provider or payment says so instead of pretending. Without it, they call the Mailer API described in `docs/API-CONTRACT.md`, which also lists the provider rules the backend must enforce and the open product decisions. None of that backend exists in this repo.

- **Product demo sign-in**: "Continue with Google", or `demo@mailer.example` / `Demo#Pass2026`. Codes: `123456` works, `000000` is expired.
- **Admin demo sign-in** (`/admin/login`): `divya.shah@mailer.example` / `Admin#Pass2026`, authenticator code `123456`. The demo session lives in memory, so reloading signs you out.

## Layout

```
app/(marketing)   website pages         app/(account)    sign-in, onboarding, /app/<org>
app/(recipient)   /u/<token> pages      app/admin        admin console
app/design-system component reference   packages/ui      shared design system
components/<surface>, lib/<area>         tests/unit       unit tests
```

## Before launch

- Set `NEXT_PUBLIC_SITE_URL` to the production domain (it's also the canonical URL) and replace the legal-entity placeholders in `lib/site.ts`.
- Put `/admin` behind VPN or zero-trust access. Hiding things in the UI isn't access control: the admin API must enforce authentication, MFA and roles itself.
- See `docs/ENGINEERING.md` for conventions and known tech debt.
