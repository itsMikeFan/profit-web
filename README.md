# ProFit Web

ProFit for iPhone: a web app (PWA) friends add to their Home Screen from Safari. It mirrors the Android app
([itsmikefan/profit](https://github.com/itsmikefan/profit)): same plans, quiz, progression rules and backup file.
Data stays on each phone (IndexedDB); nothing is sent to a server.

Plan: "ProFit Web (iPhone PWA): Design and Implementation Plan" (Claude doc).

## Install on an iPhone

1. Open the site in Safari.
2. Share → Add to Home Screen → Add.
3. Open ProFit from the Home Screen icon.

## Develop

```
npm install
npm run dev        # local server
npm test           # core rules (twins of the Android Kotlin tests) and backup round-trip
npm run build      # dist/ with the service worker
```

- `src/core/` ports Android `core/*.kt` file for file. Change both apps together; the tests in `tests/core/` use the Android test values.
- `public/seed/` is copied from the Android repo, never edited here: `npm run sync-seed -- <tag or commit>` and open a PR.
- The Dexie schema version in `src/data/db.ts` must equal the Android Room version, or Android refuses web backups.

## Deploy (Cloudflare)

Cloudflare dashboard → Workers & Pages → Create → Import a repository → `profit-web`.
Build command `npm run build`, deploy command `npx wrangler deploy` (config in `wrangler.jsonc`).
Every merge to `main` deploys; turn on preview builds to get a link per pull request.

## Credits

Exercise data and photos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense).
