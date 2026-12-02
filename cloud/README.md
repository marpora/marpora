# Marpora Cloud

Teacher accounts and classroom records for Marpora, at `https://api.marpora.com`. Teachers sign in with a six-digit code sent by email; the first sign-in needs an invite. The desktop app keeps the token in the OS keychain and uploads each live session record after saving it next to the deck. Design and decisions: [docs/accounts-design.md](../docs/accounts-design.md).

One Cloudflare Worker (`marpora-cloud`) with a D1 database (`marpora`) and a rate-limit binding. Email goes through [Resend](https://resend.com)'s REST API from `login@marpora.com`. Students never have accounts; records contain only their aliases (`p1`, `p2`, …).

## API

All paths start with `/v1`. Everything except `auth/code` and `auth/verify` needs `Authorization: Bearer <token>`. Errors are `{"error": "<code>"}`.

| Method | Path | Body / query | Result |
| --- | --- | --- | --- |
| POST | `/auth/code` | `{email, invite?, language?}` | Always `202 {ok: true}`; emails a code only to a registered address or with a valid invite |
| POST | `/auth/verify` | `{email, code, device}` | `{token, email, expiresAt}`; creates the account on first use |
| POST | `/auth/logout` | | `204`; revokes this token |
| GET | `/me` | | `{email, createdAt, devices: [{id, name, createdAt, lastUsedAt, expiresAt, current}]}` |
| DELETE | `/me/devices/:id` | | `204`; signs that device out |
| DELETE | `/me` | `{code}` (a fresh sign-in code) | `204`; deletes the account and all its data |
| GET | `/courses` | | `{courses: [{id, name, createdAt, archived, records}]}` |
| POST | `/courses` | `{name}` | `201` course |
| PATCH | `/courses/:id` | `{name?, archived?}` | course |
| PUT | `/records/:id` | `{course?, record}` | summary; `id` must be `<code>-<YYYYMMDD-HHMMSSZ>` of the record's start, so uploads are idempotent |
| GET | `/records` | `?course=<id>\|none&before=<startedAt>&limit=50` | `{records: [summary], next}`; summaries only |
| GET | `/records/:id` | | summary plus `record` (the version 1 record from [live/README.md](../live/README.md)) |
| DELETE | `/records/:id` | | `204` |

A record summary is `{id, course, title, deckFile, deckSha256, startedAt, endedAt, participants, polls, signals, lost, fast, uploadedAt}`: `polls` and `signals` are counts, and `lost` / `fast` split the signals by kind.

## Sign-in rules

- Codes: six digits, valid 10 minutes, five attempts, stored only as an HMAC keyed by `CODE_SECRET`. A new request replaces the previous code.
- Requests per address: 3 per 10 minutes and 10 per day, counted whether or not the address is registered, so neither the answer nor the limit reveals who has an account. The email is sent after the response for the same reason.
- Requests per client IP: 10 per minute on the sign-in endpoints (Cloudflare rate limiting; approximate and per location).
- Tokens: 32 random bytes, stored as SHA-256, expire after 90 days without use.
- CORS admits only the desktop app (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`) and the development editor on port 1420.
- Records up to 1 MB each.

## Develop and test

```sh
npm ci --prefix cloud
npm --prefix cloud test        # Worker + D1 under Miniflare; Resend is stubbed
npm --prefix cloud run dev     # http://127.0.0.1:8788, codes printed to the console, invite DEV-INVITE
```

For automated tests the dev server also reads `PORT`, `MARPORA_DEV_MEMORY=1` (nothing kept on disk), `MARPORA_DEV_TOKEN` (signs in `dev@example.test` with that token) and `MARPORA_DEV_ORIGINS` (extra CORS origins). `npm run test:live` uses them to upload a real live session record and read it back in session history.

## Operate

Needs `npx cf auth login` with the owner's account. Secrets live in `cloud/.secrets.env` (git-ignored, mode 600):

```
CODE_SECRET=<64 hex characters; changing it invalidates pending codes only>
RESEND_API_KEY=<Resend API key with sending access to marpora.com>
```

```sh
npm --prefix cloud run migrate:check   # list unapplied migrations
npm --prefix cloud run migrate         # apply migrations/*.sql to the remote database
npm --prefix cloud run deploy:check    # build and show bindings, uploads nothing
npm --prefix cloud run deploy          # deploy with the secrets above
npm --prefix cloud run invite -- --uses 1 --days 30 --note "who"   # prints the invite once
```

Apply migrations before deploying code that needs them. Observability is off, so failures to send email are not visible in production; enable it temporarily when debugging.

### Email (Resend)

`marpora.com` is verified in Resend; its SPF/DKIM records are in Cloudflare DNS. The free plan allows 3,000 emails per month and 100 per day per Resend account; over quota, Resend refuses the send and the user simply gets no code, so ask them to try later. Open and click tracking stay off: sign-in emails carry no links.
