# AxialKitchen

A paid kitchen stock app for many companies. The owner (platform admin) sells codes by hand; a code opens or renews a company for a number of days. Design: `docs/superpowers/specs/2026-12-30-axialkitchen-design.md`.

The owner is not a programmer. Explain things in plain words.

## Where things are

- `supabase/migrations/`: tables live in the private `app` schema. Apps reach them only through functions in `public`, and each one calls `app.guard` (company data) or `app.require_admin` (owner). `tests/access.test.ts` lists every function and who may call it, and fails when a new one is not listed.
- `supabase/functions/account/`: the only code with the secret key. Opens companies, adds users, sets passwords.
- `src/kitchen/`: customers' tabs. The owner sees the same screens in support mode. `src/owner/`: the owner's panel at `/admin`. `src/lib/words.ts`: every phrase, English and Arabic together.
- `preview/`: the real screens on made-up data, for showing the app without the live system. `node preview/build.mjs` writes `dist-preview/`. `preview/server.ts` repeats the server's rules, so change it when they change. It is never published to customers.
- `site/`: the starter. The owner hosts it on their own website and never has to touch it again; the same files are inside the Android app. It asks `public_config` which version is current and runs that version from the database's public store `app`. Keep it tiny and stable: changing it means asking the owner to upload it again and making a new APK.
- `android/`: a small app around the starter. It needs no website. Most changes need no new APK.

## Rules

- Never edit a migration that is already live. Add a new file.
- Companies never mix. A table with customer data has `company_id`, and a link between two such tables includes it: `foreign key (item_id, company_id) references app.items (id, company_id)`. `tests/apart.test.ts` checks both, and that no function touches another company's records.
- The store `app` holds the code every device runs. It takes files only while a release is being made, into a folder with a secret name (`20261230000003_release.sql`, `tests/release.test.ts`). Never add another way in.
- People share PCs. Requests go through `call`, `account` or `supabase` in `src/lib/api.ts`, which cut off whatever is on its way when a person leaves. Say things with `useToast`, and hand over a file only if `useStillHere` says so. The walks `late`, `two` and `leaving` in `e2e/run.mjs` check this.
- A number that counts for all companies together (`seq`) never leaves the database.
- A kitchen's money is Iraqi dinars, whole: show it with `money`. There is no other currency. The price of AxialKitchen itself is in dollars and set in the owner's Settings.
- Every number is typed in a `NumberField` (`kind` says what it is) and read with `parseAmount`, `parseCash` or `parseWhole`. They never guess: "25,00" or "150,0000" is refused with an example, because a guess saves a hundredth of a price. Give `was` when an entry is edited, so what is already in the books is always accepted.
- Nothing below zero: the tables refuse it, the functions explain it, `NumberField` does not take the sign.
- Errors are phrases: raise `app.fail('key')` and add `"err.key"` to `words.ts` in both languages.
- Phones and PCs a few years old have to work: nothing newer than Chrome 88 and Safari 15.4 without a fallback (the walk `breaks` takes the newer things away). `site/start.js` tells older ones to update.
- Layout uses logical properties only (`inline`, `block`, `start`, `end`), so Arabic mirrors by itself.
- Anything that changes stock calls `app.take_turn` first and `app.settle` for each item it touched. A function that adds something takes `p_send` (see `app.sent_before`), and one that edits an entry takes `p_rev`, so retries and old forms do no harm.
- Chefs must never receive prices from the server. Hiding them on screen is not enough.
- Never commit `android/*.keystore` or `android/keystore.properties`. The owner keeps the only copy. Without it no update can be installed over the old app.

## Checking a change

```bash
npx supabase start -x studio,imgproxy,logflare,vector,realtime,postgres-meta,supavisor
npx supabase db reset
npm test
npm run build && npm run e2e
```

`.env.local` must hold the local address and publishable key that `supabase start` prints. `npm run e2e` publishes `dist/` to the local database first.

## Publishing (what the owner means by "publish" or "update")

The live database is the Supabase project `axialkitchen` (`cempsxntapwygvdgnuiq`). It has been live since 2026-12-31 with migrations 1 to 3 and Android app number 1, so those files stay as they are. The same account has a second, empty project, and the owner has other projects in another account: leave those alone. The owner hosts the starter themselves; never touch their website.

1. Run every check above.
2. If there are new migrations, apply them to the live project first. They must also work with the version people are using now. Redeploy the `account` function if it changed, with JWT verification off (it checks callers itself).
3. `.env.live` holds the live address and publishable key, like `.env.example`. It is not in the repository; both values can be read from the project at any time.
4. `npm run release` builds and checks the files (`-- --apk` also makes a new Android app: raise `versionCode` first, and the signing key must be in `android/`). It prints a line to run in the live database, which answers with a folder.
5. `npm run release -- send <folder>` uploads the files, checks each one, and prints the last line. Running that makes the version live: the server refuses older copies at once, so every device asks to update within about a minute.
6. Something wrong with a version? Publish again from the older code. Versions only go forward.

Only when `site/` changed: send the owner `dist/site` as a zip to upload again, and make a new APK.

## First-time setup of the live system

Steps 1, 3, 4 and 5 are done. Steps 2 and 6 are the owner's.

1. Apply the migrations, then deploy the `account` function with JWT verification off. It needs no secrets of its own.
2. In Authentication settings: "Allow new users to sign up" and anonymous sign-ins off, shortest password 8, "Require current password when updating" on, "Secure password change" off (it would send emails nobody gets), authenticator apps (TOTP) on. Under Rate limits, raise "Token refreshes" to at least 1000: it also covers signing in, and a whole building shares one internet address.
3. The owner makes their own login: Authentication, Users, "Add user", with "Auto confirm" on. They type the password themselves; never ask for it.
4. Make that login the owner. It must answer with exactly one row: `insert into app.platform_admins (id, name) select id, 'Owner' from auth.users where email = lower('<their email>') returning id;`
5. Publish as above with `-- --apk`, then give the owner `dist/site` as a zip, the APK and the signing key.
6. The owner uploads the starter, opens it, chooses "Owner sign in", and in Settings sets up the authenticator, the contact details and the web address of the app.
