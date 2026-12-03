# Pei了U來 麻將館 · Mahjong tracker

Mobile-friendly Traditional Chinese mahjong results, rotating participation, settlement, player history, rankings, and cumulative trends. Hostname: **https://mahjong.uuchen.dev**.

## Architecture

The original repository contained only a README. This implementation uses Node.js 24's built-in HTTP server and SQLite, with no external runtime dependencies. The frontend uses native browser modules. `migrations/001_initial.sql` creates players, remembered devices, sessions, participation, results, and login throttling; migrations run transactionally on startup. WAL mode and foreign keys are enabled.

The first two SPA pages are: `/sessions` for active sessions and settled history, and `/rankings` with three smaller tabs for cumulative rankings, per-game averages, and selectable-player trends. The chart initially selects only the current player, or no one when no profile is selected; switching profiles resets that default. Available profiles are alphabetized. Chart checkboxes use the same solid accent as the main navigation and ranking sub-tabs. Adjacent line samples identify ten distinct colors, followed by ten dotted variants. Session details use `/sessions/:id`; player histories use `/players/:id`. Internal navigation uses browser history without reloading the document, with direct URLs and refresh supported by the server. Existing `/#home`, `/#rankings`, `/#trend`, `/#session/:id`, and `/#player/:id` links remain supported. The root URL opens `/sessions`.

- Points are stored as integer hundredths, with up to two decimal places accepted. Settlement sums use BigInt for exact zero checks.
- Each session has editable 底／台 (default 3/1) and a USD-per-point multiplier (default 0.25×). 底／台 records scoring rules; money equals net points × that session's multiplier. Multipliers have four decimal places of precision; money uses exact integer millionths of USD, displaying extra decimal places when necessary instead of silently rounding fractional cents. Totals sum each session's converted amount, so different multipliers remain correct.
- Result entry uses 贏／輸／持平 selectors and an unsigned numeric amount. Participation games appear alongside points directly on each player's card. The selected player's card appears first. Admins edit total games and scoring settings directly on the session page. Settled settings require reopening first.
- Admins can remove ongoing or settled sessions, and clear individual active-session results. Session deletion is soft: it hides the session and excludes it from rankings, histories, trends, and money totals, while retaining records for operator recovery. Clearing a result preserves its version and requires it to be resubmitted before settlement. Deletion rejects stale confirmations, including new joins or result edits made after the confirmation opened.
- Players select profiles without verification. Names and optional Zelle phone/email are public. An HttpOnly device cookie remembers their selection for a year.
- New player names must be unique after Unicode NFKC normalization, case folding, trimming, and collapsing repeated whitespace. Both the profile form and server reject duplicates. Migration `003_unique_player_names.sql` reserves normalized names with a unique index while preserving any existing duplicate profiles and their history.
- Admin passwords exist only in server configuration / Kubernetes Secret. Login rotates the opaque device token; only its hash is stored in SQLite. Production cookies use `__Host-`, Secure, HttpOnly and SameSite=Strict. Admin authorization lasts 30 days, survives restarts, and is independent of player selection. Logout revokes it server-side.
- Login attempts are limited to ten per 15 minutes per connecting address. Behind the tunnel/Traefik setup that address can be shared. Forwarded client IP headers are intentionally not trusted.
- Every administrative action checks server-side permissions. Cross-origin writes are rejected and JSON is required.
- Players edit their own active entries; admins edit any active entry. Settled entries require reopening first. Results and settings carry versions; stale writes return 409. Participation has a composite primary key; repeated joins are idempotent. SQLite transactions serialize writes and settlement.
- Settlement requires a finalized positive total, at least one participant, complete results, participation within the total, and exactly zero net points. A mismatch with total × 4 requires explicit administrator acknowledgment.
- Rankings and histories include settled sessions only. Average uses total net points / total actual participation, with the denominator shown. No settled participation means an empty average. Session order is date, creation timestamp, then ID, including sessions on the same date.

## Run locally

Node.js 24 or newer is required. In PowerShell:

```powershell
$env:ADMIN_PASSWORD = 'choose-a-password-with-at-least-12-characters'
node src/server.js
```

Open http://localhost:3000. `DB_PATH` defaults to `data/mahjong.sqlite`; `PORT` defaults to 3000. Set `NODE_ENV=production` behind HTTPS, and set `PUBLIC_ORIGIN` to the public HTTPS origin. Never use an example password in production.

Run `node --test`. Tests cover six players with unequal participation, exact decimals, missing versus zero, permissions, repeated joins, conflicting edits, finalization, zero-sum rejection, warning acknowledgment, settlement/reopening, profile switching, secure cookies, CSRF, database restart, and weighted ranking recalculation. The 390px mobile flow was also checked in a real browser.

For development, run `npm ci` once, then `npm run format` to format source, templates, styles, documents, and deployment configuration. `npm run format:check` verifies formatting in CI. Development tools are pinned; production still has no external runtime dependencies. SQL migrations are laid out manually for readability. Migration `002_session_settings.sql` upgrades existing records to the default 3/1 and 0.25× settings without changing their points or participation.

### Styling and appearance

Huninn (粉圓) is self-hosted under the SIL Open Font License; the license is in `public/Huninn-OFL.txt`. Body text and controls use the natural regular weight for clear Chinese strokes, with bold reserved for headings and emphasis. Light mode uses a pale mint #E5F4EB shell; dark mode uses neutral slate surfaces and pastel accents. Scattered mahjong tiles sit behind a translucent page card.

Tailwind CSS v4 compiles the human-readable `styles/input.css` into `public/style.css`. Components use Tailwind utilities and `@apply`, with semantic pastel palette tokens for light and dark modes. Run `npm run build:css` after changing styles or templates, or `npm run watch:css` while developing. Commit the generated CSS because Argo CD mounts ready-to-serve assets. CI rebuilds it and rejects stale generated output. The Dockerfile serves this same committed output. No browser CDN or runtime CSS compiler is used.

The header offers sun / computer / moon icon buttons for 淺色模式 / 跟隨系統 / 深色模式, with tooltips, accessible names, and pressed states. A shared highlight slides between buttons over 200ms, respecting reduced-motion preferences. Follow system is the default and responds to live system changes. Manual choices persist in browser local storage and synchronize across tabs. `theme.js` runs before the stylesheet to avoid flashing the wrong appearance. Wins use green and losses use red in points, money, previews, and selectors, with explicit 贏/輸 labels and signs retained. Pastel surfaces have darker text in light mode and brighter text in dark mode.

### Payments and mobile controls

The third SPA page, `/payments`, shows an exact minimum-transfer plan in USD, with the current player's pending payments pinned first. Only debtors pay and only creditors receive, using remaining balances after recorded payments. Ranking displays remain points-only. The solver maximizes disjoint zero-sum groups, then creates direct debtor-to-creditor transfers within each group. Exact opposite pairs are isolated first; subset dynamic programming handles up to 20 remaining nonzero balances, with exact partition search beyond that. Optimization is exponential for large active groups and runs in a cached worker thread instead of blocking HTTP handling.

Migration `005_payments.sql` stores a separate payment ledger with integer-millionth amounts as decimal text. A sender or browser admin may mark a proposed payment complete; receivers and unrelated regular players cannot. Admins can record an existing payment with any sender, receiver, and positive USD amount, even when it differs from the suggested plan. This records actual transfers; it never sends money. Admins may void a mistaken mark, removing it from the visible history while retaining an internal audit record. The server validates the complete plan revision and exact amount inside a transaction. Unique request IDs prevent duplicate submissions; stale or simultaneous conflicting submissions are rejected. Paid marks recalculate remaining obligations and never alter session scores. Session titles and dates can be edited with matching pencil icons by admins without reopening settled sessions, using optimistic versions.

The app uses native browser refresh gestures without custom touch-to-refresh handlers. Saved actions refresh data automatically. All popup stages support outside-touch dismissal, including profile-switch confirmation. Phone layouts use smaller typography, a single-row header, and full-width payment cards; laptop layouts use two payment columns. New and edited player names are limited to 12 characters; existing profiles are never automatically truncated.

## Deploy through K3s / Argo CD

`k3s-server/apps/mahjong-tracker.yaml` registers this private repository with the existing apps root. It uses the existing automated sync, Traefik, and wildcard Cloudflare Tunnel conventions. No new tunnel is needed for `mahjong.uuchen.dev`.

The root Kustomization packages this small dependency-free source in hashed ConfigMaps and uses the official `node:24-alpine` image. Code changes change ConfigMap names and roll the Deployment. This avoids a private image-registry credential. A Dockerfile is also provided and built in CI as an alternative packaging check.

The full Huninn font exceeds a single ConfigMap's size limit. `npm run build:font` compresses it into four binary parts, each under the limit. An unprivileged init container copies the public assets and reconstructs the checksum-verified font into an ephemeral shared volume before the app starts. No external font download is required at startup. Commit the generated `k8s/font` parts when changing the font; CI checks they match the source font. The database and backup volumes remain persistent and separate from these static assets.

1. Create namespace `mahjong-tracker`.
2. Create Secret `mahjong-admin` there with a `password` key (at least 12 characters). The operator supplies this; never commit it.
3. Give Argo CD read-only access using the organization GitHub App and URL-prefix credential template described in `k3s-server/docs/github-app-access.md`. Keep the App private key only in its protected local file and the Argo CD Secret, never in Git. This covers all organization repositories without individual deploy keys.
4. Push application source and the k3s-server Application manifest. Argo CD reconciles the root Kustomization at `.`. Validate with `kubectl kustomize .`.
5. Check `kubectl -n argocd get application mahjong-tracker` and `kubectl -n mahjong-tracker rollout status deployment/mahjong-tracker` using the existing kubeconfig.
6. Confirm public HTTPS `/api/health`, then complete a player-to-settlement flow.

One replica with Recreate updates avoids multiple writers across nodes. Default K3s local-path storage allocates a 2Gi database PVC and a separate 5Gi backup PVC, surviving Pod replacement. Do not delete namespace/PVCs during releases. The Deployment cannot start until the operator creates its admin Secret.

## Backups and restore

`mahjong-backup` runs daily at 11:00 UTC (03:00 PST / 04:00 PDT), keeps 30 snapshots, and uses SQLite's online backup API followed by `PRAGMA integrity_check`. It runs on the app's node for local-path volume compatibility. Trigger and inspect the first backup:

```powershell
kubectl -n mahjong-tracker create job --from=cronjob/mahjong-backup mahjong-backup-initial
kubectl -n mahjong-tracker logs job/mahjong-backup-initial
```

The backup PVC protects against application mistakes, not host/disk loss. Copy snapshots to your off-host backup destination; none was supplied. Snapshots include public profile information and hashed browser tokens; restrict access.

Restore procedure: scale the Deployment to zero, suspend the CronJob, mount both PVCs in a temporary maintenance Pod, preserve the current database plus WAL/SHM files, copy the chosen verified snapshot to `/data/mahjong.sqlite`, and remove only the old WAL/SHM files after preserving them. Run an integrity check before scaling back to one. Unsuspend backups and verify rankings. Never restore over a live writer. Revoke admin sessions after an older snapshot restore if logout revocations may have been rolled back.

## Operations

### Confirmed 2026 historical import

`imports/legacy-2026.csv` preserves the 78 original USD transfers. `scripts/import-legacy-2026.js` aggregates them into 25 settled sessions, merging Uu → UU and brian → Brian while retaining Grace and Grace Y separately. All sessions use 3/1 and a 0.25 USD multiplier. Counts are operator-confirmed: two 將 per session and participant, except Oct 22 (one 將 for all three players) and Oct 25 (two 將 for Pei, UU, Alx; one for Matt and Grace). Settlement records finalized scores and does not imply payment.

Run from the application directory with `DB_PATH` pointing to the intended database. Use `node scripts/import-legacy-2026.js --dry-run` first; it rolls back every write. `--apply` commits the entire batch in one transaction. The importer reuses unambiguous existing profiles without changing Zelle, creates missing profiles with blank Zelle, and uses stable session IDs. Identical reruns skip records; conflicting dates, ambiguous profiles, or changed imported results abort without overwriting records. Always back up the live database before importing.

CI runs Node tests, renders Kustomize, and builds the alternative Docker image. Argo CD observes main directly; run local tests before pushing. For rollback, revert in Git, checking schema compatibility and backing up first. Do not downgrade across schema changes without a migration plan.

The upper-right button opens the current player's editable name and Zelle popup; switching players is available inside it and requires confirmation. Edits preserve player identity and history. Migration `004_profile_versions.sql` adds optimistic versions so stale edits cannot overwrite newer details; the update also checks the selected player ID to prevent saving to a different profile after another tab switches players. Names use the same duplicate rules for creation and editing. Viewing profiles and selecting players intentionally require no authentication. There is no payment integration.
