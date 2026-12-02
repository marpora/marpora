# Marpora Live

Anonymous classroom responses for a running Marpora presentation. The presenter starts a live session from the presenter console; students open a short link or scan a QR code and answer check questions. When the session ends, the full record is saved next to the deck, keyed by slide ID, and the service deletes its copy.

Feedback is gathered when students already have their phones out, during a question:

- **I don't know** is offered with every question, so nobody has to guess. Its key is `?`.
- **Which part was least clear?** After the answer is revealed, students may name one of the slides taught since the previous question, or say all was clear. The presenter sees the most named slides and can jump back to them.
- **Lost here** is the one button available the rest of the time.

No accounts, names, cookies, analytics or third-party resources. One Cloudflare Worker plus one SQLite-backed Durable Object per session.

## How a session works

1. **Start.** The editor sends `POST /api/sessions` with the deck title. The Worker picks a six-character join code (no `0/O/1/I/L`), claims the Durable Object named by that code and returns the code, a random host token and the join URL. Only the token's SHA-256 hash is stored.
2. **Presenter socket.** The editor opens `wss://…/api/sessions/<code>/host` and sends `{type: "auth", token}` as its first message. A wrong token closes the socket with code 4003. The token is never placed in a URL.
3. **Students.** `GET /j/<code>` serves the student page with a strict CSP. Its socket at `/api/sessions/<code>/join` sends `{type: "hello", device}`, where `device` is a random ID kept in that browser's local storage. The device ID is mapped to an alias (`p1`, `p2`, …); only aliases leave the service.
4. **During class.** The presenter sends `slide` (index, slide ID, title), `open` (question and options taken from the slide), `close` and `reveal` (with `segment`: the slides since the previous question). Students send `vote` (an option key or `?`, changeable until the question closes), `unclear` (a slide index from the segment, or `null` for all clear; changeable while the question is current) and `signal` (`lost`, at most once per 15 seconds per slide). The correct answer, the counts and the least-clear question reach students only after `reveal`.
5. **End.** `POST /api/sessions/<code>/end` with `Authorization: Bearer <token>` closes the question, disconnects everyone and returns the record. It is idempotent for the grace period.
6. **Deletion.** A Durable Object alarm deletes all session data 24 hours after the end, or 12 hours after creation for a session nobody ended.

Limits: 1,000 participants per session, 8 options, 4 KB per message.

## Record format

The editor writes `.marpora/sessions/<deck>-<YYYYMMDD-HHMMSSZ>.json` beside the deck (browser builds download it):

```json
{
  "version": 2,
  "code": "G9VDJW",
  "title": "trees",
  "startedAt": "2026-12-01T14:30:05.123Z",
  "endedAt": "2026-12-01T15:20:00.000Z",
  "participants": 31,
  "polls": [{ "slide": 1, "slideId": "s-quiz", "question": "…", "options": [{ "key": "A", "text": "…" }], "answer": ["C"], "counts": { "A": 4, "C": 25, "?": 2 }, "votes": [{ "participant": "p1", "choice": "C", "at": "…" }], "openedAt": "…", "closedAt": "…",
    "unclear": { "slides": [{ "index": 0, "id": "s-intro", "title": "Trees" }], "votes": [{ "participant": "p1", "slide": 0, "at": "…" }, { "participant": "p2", "slide": null, "at": "…" }] } }],
  "signals": [{ "kind": "lost", "slide": 3, "slideId": "s-k3x9q2", "participant": "p7", "at": "…" }],
  "deck": { "file": "trees.md", "sha256": "…", "slides": [{ "index": 0, "id": "s-intro", "title": "Trees" }] }
}
```

`deck.sha256` identifies the exact Markdown that was presented; `slideId` keeps feedback attached to the right slide after later edits. `unclear` is present only when the reveal named slides. Version 1 records (before December 2026) have no `?` answers or `unclear`, and their signals may also be `fast`.

## Questions in Markdown

Any slide with a list whose items start `A.`, `B.`, `C.` … in order is a question; the slide heading is the question text. `<!-- answer: C -->` optionally names the correct option (`B, D` for several). Like `slide-id`, it never appears in speaker notes.

## Develop and test

```sh
npm ci --prefix live
npm --prefix live test        # Worker + Durable Object under Miniflare
npm --prefix live run dev     # http://127.0.0.1:8787
npm run test:live             # also runs the editor ↔ service ↔ student browser test
```

Point a browser development build at the local service with `VITE_MARPORA_LIVE_URL=http://127.0.0.1:8787 npm run dev`. Browser builds offer live sessions only when that variable is set; the desktop app uses `https://live.marpora.com` (its development CSP also allows `127.0.0.1:8787`). To rehearse with real phones on the same Wi-Fi, run `HOST=0.0.0.0 npm --prefix live run dev` and use the machine's LAN address.

## Deploy

`cloudflare.config.ts` declares the Worker `marpora-live`, the `LiveSession` SQLite Durable Object, the `SESSIONS` binding and the `live.marpora.com` custom domain. `cf` (1.0 release candidate) builds the Worker through the Cloudflare Vite plugin (`vite.config.js`) and deploys it:

```sh
npm --prefix live run deploy:check   # build and print the plan, nothing is uploaded
npm --prefix live run deploy         # needs `npx cf auth login` with the owner's account
```

The service also answers at `https://marpora-live.x-sites.workers.dev`. For a few minutes after a deploy, a custom domain can answer with Cloudflare errors 1101 or 1104 while the new version propagates; those cleared on their own after the first deploy. Observability is off, so `cf observability tail` shows nothing; enable it in the config temporarily when debugging. The Durable Objects free plan covers classroom-scale use; check current Workers and Durable Objects pricing before wider rollout.
