# First-run setup — short design

Approved 2026-11-30: the owner chose **"Setup code"** over "first account is admin".

## Why
A new self-hoster currently has to make an account, run `scripts/make-admin.sh`, sign out and back in, then
find the key field on the Admin page. On top of that, an empty install lets anyone make the first account
without an invite. The goal is to go from `docker compose up` to a working app in one obvious path, without
handing admin rights to whoever reaches a fresh server first.

## Goals
- The person who can read the server log becomes the admin from the sign-up page. No script, no sign-out.
- Right after that, a guided screen helps them add the Claude key.
- Installs that already have an admin see no change.

Non-goals: email verification, multi-step wizards, changing how later admins are made (`make-admin.sh` stays).
Anti-goal: a stranger who finds a fresh install gets admin rights or a free account.

## Approaches
- **Setup code (chosen).** While no account is an admin, the server prints a one-time code in its log. A
  sign-up with that code becomes the admin. Costs one copy-paste from the log; safe on a public server.
- First account is admin. No extra step, but whoever signs up first on a reachable server owns it.

## Design
**Setup code (backend `services/setup.ts`)**
- *Setup is needed* while no account has admin rights.
- While it's needed, the server makes a 12-character code from letters and digits that can't be mistaken
  for each other, shown as `ABCD-EFGH-JKLM`. It's printed in the log at startup, or the first time the
  sign-up page asks while none exists. The code is kept in memory only, so a restart makes a new one.
- When the code is checked, case, spaces and dashes don't matter, and the comparison is timing-safe.
- **Right code:** the account is made with admin rights and the code stops working at once. One sign-up at
  a time can try it, so two people at once can never both become admin.
- **Wrong code:** a 403 that says to copy it again from the log. No account is made.
- **A code after setup is done:** a 403 that says the site is already set up.
- The code also stands in for an invite. The old rule, "the first account on an empty install needs no
  invite", is **removed**: on an invite-only site you now need an invite or the setup code.
- `GET /api/auth/signup` adds `setup: boolean`.

**Sign-up page**
- On an invite-only site with no valid invite while setup is needed, the page becomes **Set up this site**:
  - fields: Setup code, then the usual fields
  - the code is required
  - a hint gives the exact log command
- On an open site, or with a valid invite, while setup is needed, the usual form gets an optional field:
  "Setup code (only if you run this site)".
- After the admin account is made, the sign-in page says "Your admin account is ready. Sign in to finish
  setting up."

**Add your Claude key (`/setup`, admins only; others go to the dashboard)**
- It opens by itself when an admin lands on the dashboard and no key is set, unless they pressed **Do this
  later** in this browser session.
- Three short steps:
  1. open console.anthropic.com
  2. create a key under API keys
  3. paste it and press **Save key**, which checks the key with Anthropic as the Admin page does
- It also says what a lesson roughly costs.
- When the key is saved, it shows **You're all set** with **Start your first plan**, plus **Make an invite
  link** on invite-only sites.
- While no key is set, admins see a quiet "Finish setting up" notice on the dashboard that links here.

**Docs and tests**
- README "First account and admin" becomes:
  1. read the code
  2. sign up with it
  3. add the key on the screen that opens
- `make-admin.sh` stays, for adding more admins.
- In the test copy:
  - the AI key comes from the setup flow, not from `.env`
  - `run.sh` reads the code from the backend log and hands it to the security checks and the click-through

## Left to the builder
Exact wording, layout within the Studio rules (one accent action per screen), and how the key-status state is
shared between the notice, the auto-open and the page.
