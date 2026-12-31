# AxialKitchen

A paid kitchen stock app for many companies. The owner (platform admin) sells codes by hand; a code opens or renews a company for a number of days. Design: `docs/superpowers/specs/2026-12-30-axialkitchen-design.md`.

The owner is not a programmer. Explain things in plain words.

## Where things are

- `supabase/migrations/`: tables live in the private `app` schema. Apps reach them only through functions in `public`, and each one calls `app.guard` (company data) or `app.require_admin` (owner). `tests/access.test.ts` lists every function and who may call it, and fails when a new one is not listed.
- `supabase/functions/account/`: the only code with the secret key. Opens companies, adds users, sets passwords.
- `src/kitchen/`: customers' tabs. The owner sees the same screens in support mode. `src/owner/`: the owner's panel at `/admin`. `src/lib/words.ts`: every phrase, English and Arabic together.
- `preview/`: the real screens on made-up data, for showing the app without the live system. `node preview/build.mjs` writes `dist-preview/`. `preview/server.ts` repeats the server's rules, so change it when they change. It is never published to customers.
- `android/`: a small app that shows the site. Most changes need no new APK.

## Rules

- Never edit a migration that is already live. Add a new file.
- Companies never mix. A table with customer data has `company_id`, and a link between two such tables includes it: `foreign key (item_id, company_id) references app.items (id, company_id)`. `tests/apart.test.ts` checks both, and that no function touches another company's records.
- People share PCs. Requests go through `call`, `account` or `supabase` in `src/lib/api.ts`, which cut off whatever is on its way when a person leaves. Say things with `useToast`, and hand over a file only if `useStillHere` says so. The walks `late` and `two` in `e2e/run.mjs` check this.
- A number that counts for all companies together (`seq`) never leaves the database.
- A kitchen's money is Iraqi dinars, whole: show it with `money`, type it in a `MoneyField`, read it with `parseCash`. There is no other currency. The price of AxialKitchen itself is in dollars and set in the owner's Settings.
- Nothing below zero: the tables refuse it, the functions explain it, `NumberField` does not take the sign.
- Errors are phrases: raise `app.fail('key')` and add `"err.key"` to `words.ts` in both languages.
- Layout uses logical properties only (`inline`, `block`, `start`, `end`), so Arabic mirrors by itself.
- Anything that changes stock calls `app.take_turn` first and `app.settle` for each item it touched. A function that adds something takes `p_send` (see `app.sent_before`), and one that edits an entry takes `p_rev`, so retries and old forms do no harm.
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
6. For a new APK also run the second line it printed (`min_apk` and `apk_url`). The first page offers the Android app only once `apk_url` is set.

## First-time setup of the live system

Done once, on the owner's own Supabase project (never on their other projects).

1. Apply both migrations, then deploy the `account` function with JWT verification off. It needs no secrets of its own.
2. In Authentication settings: turn off "Allow new users to sign up" and anonymous sign-ins, set the shortest password to 8, turn on authenticator apps (TOTP). Leave email confirmation as it is: customers never get emails.
3. The owner makes their own login: Authentication, Users, "Add user", with "Auto confirm" on. They type the password themselves; never ask for it.
4. Make that login the owner: `insert into app.platform_admins (id, name) select id, 'Owner' from auth.users where email = '<their email>';`
5. Write `.env.production` (address and publishable key), create the Netlify project `axialkitchen`, then publish as above with `-- --apk`.
6. The owner signs in at `/admin`, opens Settings and sets up the authenticator and the contact details.
