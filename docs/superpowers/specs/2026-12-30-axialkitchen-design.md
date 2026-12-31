# AxialKitchen: design (approved 2026-12-30)

## Why
The owner sells a kitchen stock app to companies for $100 a month or $1,000 a year. Customers pay
the owner directly and receive a code. When time runs out the app locks, the data stays, and the
owner renews it. Managers need to see what came in, what was cooked, what is left and how many
people ate.

## Goals
- English and Arabic (full right-to-left layout), on PC and Android (APK).
- Owner controls every company: codes, renewals, locks, password resets, support access, messages.
- Publishing a new version forces every open app to update before it can be used again.
- Permissions enforced by the server, not only by hidden buttons.

## Non-goals (v1)
Offline entry, card payments in the app, Play Store listing, expiry dates, waste log, .exe installer.

## Anti-goals
- A chef seeing prices or changing a tab they have no permission for.
- An expired company reading or writing data.
- Stock that can go below zero.

## People and permissions
| Role | Received | Used | Available | Customers | Overview | Prices |
|---|---|---|---|---|---|---|
| Manager | edit | edit | edit | edit | yes | yes |
| Storage | add | none | view | none | no | yes |
| Chef | none | add | view | add | no | no |
| Custom | none/view/add per tab, chosen by the manager | | | | yes/no | yes/no |

Only the manager (or the owner in support mode) edits or deletes saved entries. Every change is
written to a history the manager can read. One manager plus at most 10 active users per company.

## Rules
- **Code:** has a use-before date and a number of days. Days start when the code is used. One use.
  A manager can also enter a new code to renew; the days are added to any time left.
- **Received:** item, kg or piece, amount, and total cost or unit price; the other is calculated.
  An item keeps one unit.
- **Used:** dish, meal, date, and one or more items. Cannot exceed what is available.
- **Available:** received minus used, per item, with a low-stock level.
- **Money:** a kitchen's amounts are Iraqi dinars, shown whole. 1.250 and 1,250 are both read as 1250.
- **Nothing below zero:** no amount, cost or number of people, in the forms, the functions or the tables.
- **Cost of used food:** moving average cost, worked out again in date order after every change, so later
  fixes correct old costs. Food dated before the delivery it came from takes that delivery's price.
  Cost of food used plus the value of what is left always equals what was paid.
- **Saving:** pressing Save again after a lost connection saves once, for entries, renewals, new companies,
  users and messages. If the form changed in between, the app asks whether it is a new entry. A correction typed over an older
  copy of an entry is refused. Changing an item's unit relabels past amounts, after asking.
- **Customers:** per date and meal: customers, employees, and workers per contractor. Total is the sum.
- **Overview:** money received, cost of food used, people fed, cost per person, charts, Excel export.
- **Signing out** ends this device only, since a kitchen may share a login. A new password or removing a user
  ends every device of that person. Nothing they typed or saw stays for the next person on the device, and answers
  still on their way are dropped, so a slow connection cannot bring the last person back.
- **Expired or locked:** no data is readable except the company name and status; help messages and
  code entry still work.
- **Update gate:** the server refuses calls from old builds, and the app then offers only "Update now". The starter always runs the version the database names (see below).

## Approaches
1. **One online app plus a thin Android wrapper (chosen).** One codebase; updates reach everyone at once.
2. Native Android and Windows apps: every update means a reinstall on every device.
3. A page inside Claude: customers would need Claude accounts, and there is no APK.

## How
React + Vite; Supabase (Postgres, Auth, one Edge Function). Tables sit in a
schema the API does not expose; the app can only call permission-checked database functions.
Android is a small Java WebView app with a bridge for saving files.

The owner hosts the web page themselves (31 Dec 2026). So that updates never depend on their website, what they host is only a starter (`site/`), which runs the current version from a public, closed store in Supabase. The Android app has the same starter inside and needs no website. Addresses use `#`, so any host and folder works.
