# AxialKitchen

A paid kitchen stock app for many companies. The owner (platform admin) sells codes by hand; a code opens or renews a company for a number of days. Design: `docs/superpowers/specs/2026-12-30-axialkitchen-design.md`.

The owner is not a programmer. Explain things in plain words.

## Where things are

- `supabase/migrations/`: tables live in the private `app` schema. Apps reach them only through functions in `public`, and each one calls `app.guard` (company data) or `app.require_admin` (owner). `tests/access.test.ts` lists every function and who may call it, and fails when a new one is not listed.
- `supabase/functions/account/`: the only code with the secret key. Opens companies, adds users, sets passwords.
- `src/kitchen/`: customers' tabs. The owner sees the same screens in support mode. `src/owner/`: the owner's panel at `/admin`. `src/lib/words.ts`: every phrase, English and Arabic together.
- `android/`: a small app that shows the site. Most changes need no new APK.

## Rules

- Never edit a migration that is already live. Add a new file.
- Errors are phrases: raise `app.fail('key')` and add `"err.key"` to `words.ts` in both languages.
- Layout uses logical properties only (`inline`, `block`, `start`, `end`), so Arabic mirrors by itself.
- Chefs must never receive prices from the server. Hiding them on screen is not enough.
- Never commit `android/*.keystore` or `android/keystore.properties`. The owner keeps the only copy. Without it no update can be installed over the old app.

## Checking a change

```bash
npx supabase start -x studio,imgproxy,logflare,vector,realtime,storage-api,postgres-meta,supavisor
npx supabase db reset
npm test
npm run build && npm run e2e
```

`.env.local` must hold the local address and publishable key that `supabase start` prints.

## Publishing (what the owner means by "publish")

1. Run every check above.
2. If there are new migrations, apply them to the live Supabase project first. They must also work with the version people are using now. Redeploy the `account` function if it changed, with JWT verification off (it checks callers itself).
3. `npm run release` builds and checks the files. With `-- --apk` it also builds a new Android app: raise `versionCode` first.
4. Deploy `dist/` to the Netlify project `axialkitchen`, then check that `/version.json` shows the new build number.
5. Only then run the `update app.config set min_build = ...` line it printed. From that moment every older copy is refused until it updates. Doing this before step 4 locks everyone out.
6. For a new APK also set `min_apk` to its versionCode.
