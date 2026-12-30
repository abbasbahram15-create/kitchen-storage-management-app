# AxialKitchen Implementation Plan

> Executed natively in one session, then reviewed by independent reviewers.

**Goal:** Ship AxialKitchen v1: licensed, bilingual kitchen stock app for PC and Android.
**Architecture:** see the spec's "How".
**Tech stack:** React 19, Vite 8, TypeScript, React Query, Supabase, Java WebView (AGP).
**Spec:** docs/superpowers/specs/2026-12-30-axialkitchen-design.md

## Global constraints
- Prices shown first: $100 / month, $1,000 / year.
- Max 10 active users besides the manager. Passwords at least 8 characters.
- Every user-visible string exists in `en` and `ar`. CSS uses logical properties only.
- All data access goes through functions in `public`; tables live in `app` with no grants.
- Error messages from the server are keys (`err.*`) translated by the client.

## Review focus
- Chef calls a receipts/manager function directly: refused.
- Company expired mid-session: next call locks the app, data intact after renewal.
- Two chefs use the last stock at the same moment: only one succeeds.
- Manager lowers or deletes a receipt already used: refused with a clear message.
- Same item typed with different Arabic spelling, case or spacing: one item, not two.

## Tasks
1. **Database** `supabase/migrations/*.sql`: tables, `app.guard`, stock replay, all functions, grants.
2. **Account function** `supabase/functions/account/index.ts`: check_code, redeem, add_member, set_password, set_active.
3. **Integration tests** `tests/*.test.ts` against local Supabase, covering roles, licence, codes,
   limits, stock, races, update gate and each line of Review focus.
4. **App shell** `src/`: i18n, theme, auth, update gate, lock screen, landing, sign in, code entry.
5. **Kitchen tabs**: Received, Used, Available, Customers, Users, Overview + Excel, History, Help, Settings.
6. **Admin panel**: Companies, Codes, Messages, Settings, authenticator, support mode.
7. **Android** `android/`: wrapper, signed APK, minimum-version gate.
8. **Browser tests** `e2e/run.mjs`: full journey in both languages at PC and phone sizes, screenshots.
9. **Publish** `scripts/publish.mjs`: deploy the site, then raise the minimum build in the database.
10. **Independent review**: security, data correctness, Arabic and layout, spec coverage; fix findings.
