# dsh-tomato-ui

A Pomodoro timer that lives in the DSH web shell: an entry under the composer
opens a floating panel with a countdown ring, start / pause / reset, an
automatic break phase and per-workspace settings.

## Where it appears

| Contribution | Slot | Behaviour |
| --- | --- | --- |
| Entry chip `番茄钟` | `conversation.composer.dock` | Ambient row under the composer card; shows `mm:ss` while running. Clicking toggles the panel. The composer and its send button stay untouched. |
| Floating panel | `shell.overlay` | Click-through overlay layer; the panel opts back into pointer events, so it floats above the conversation without blocking it. |

## Timer

- Focus defaults to 25 minutes, break to 5 minutes. Both accept 1–60/180 minutes,
  adjustable with the `−` / `+` buttons or by typing.
- `开始` / `暂停` / `重置`; the ring shows the remaining share of the phase.
- When focus reaches zero the page shows `专注结束，休息一下吧` and the break
  countdown starts automatically. `跳过休息` ends the break early.
- When the break reaches zero the page shows `休息结束，开始下一轮专注吧`.
- **Closing the panel does not stop the timer.** It keeps counting in the
  background and reopens itself when a phase ends, so the notice is visible.
- Durations are locked to a running countdown; changing them applies from the
  next start.

## Settings persistence

The Client writes durations to `localStorage` and mirrors them to the Host
endpoint `POST/GET /api/dsh-tomato-api/settings`. The Host resolves the workspace
root (exact `session_id` → most recently active session → `process.cwd()`) and
stores the file at:

```
<workspace>/.dsh/pomodoro-ui/settings.json
```

The panel footer reports whether the file is in sync; without the Host endpoint
the values simply stay in the browser.

## Why this route and this slot

- A stateless web route cannot call `workingDirectory` (it needs a live Agent),
  so the Host resolves the workspace from session summaries and owns the file.
- The route is registered as a `handler` route, not a `resource` route: a
  resource route answers GET/HEAD only and returns 405 for everything else, and
  this endpoint must accept POST.
- `auth: 'anonymous'` suits a two-integer payload on the loopback server and
  works identically for `web` and `desktop` profiles.
- The composer dock keeps the entry out of the composer card, and the overlay
  slot keeps the panel out of the conversation layout.
- `shell.overlay` mounts outside the themed root, so `--dsw-alias-*` variables
  resolve to the light palette there. The panel therefore resolves its colors
  from `theme.getTheme().active.tokens` and inlines them, re-rendering on the
  `theme/change` event.

## Build and publish

- Sources live in `src/`; `npm run build` emits `lib/`. Both
  `cordis.patch.yml` and the `package.json` entries resolve to `lib/index.js`
  and `lib/client.js`.
- Commit the built `lib/`, so installing from `github:` needs no build on the
  other machine. `files` ships `lib`, the patch, locales, the icon and the docs
  only — never `src`, scripts or secrets.
