# Pei了U來 麻將館

A mobile-friendly mahjong tracker in Traditional Chinese for recording results, comparing performance, and settling up with friends.

**Live site:** [mahjong.uuchen.dev](https://mahjong.uuchen.dev)

## Features

- **牌局大廳** — Join sessions, enter net points, participation, and optional 心得 notes, and browse settled history.
- **排行與走勢** — Compare total points, points per game, and cumulative trends.
- **帳本** — View outstanding USD balances and a payment plan that avoids unnecessary small transfers. Zero balances appear in a separate table.
- **個人** — Review your results and history, and edit your photo, name, 稱號 tag (up to 7 characters), and Zelle details from the pencil on your profile card.

Home Screen apps use bottom navigation, with page-level subtabs directly above it. Browsers keep navigation at the top. The header gear opens personal settings; holding it opens admin access. Settings include light/system/dark appearance, six primary accent colors saved on the device, and a collapsible notifications section whose overall switch stays visible.

Players can remove their own results before settlement and leave a session once they have no result recorded. They can rejoin later.

New sessions offer **按將分段記錄**: report one game or a consecutive range, such as 第 1 將 and 第 3–4 將 after a break. Points and participation add up automatically; overlapping entries are rejected. Each entry can include a 心得. Existing sessions retain their original whole-session reporting.

Each 將 has four 圈 per seat. **參與圈數** defaults to four; substitutes can report one to three 圈 for a single 將, allowing more than four reporters. A game closes to new entries at 16 reported 圈. Editing or deleting participation can reopen it. Combined reports require four 圈 in every selected 將. Participation and averages use four 圈 as one equivalent 將; win rates weight the reported outcome by 圈, while any partial 將 counts once toward streaks. Partial entries cannot set best/worst single-將 records. Actual points and settlement balances are never extrapolated.

Admins can add existing players to future or live sessions from **加入其他玩家**, without switching their own profile. Added players start without results and must have complete results before settlement. Settled sessions must be reopened before adding players.

Players select a profile without verification. Profile information is public. Admin access is separate and stays with the browser when switching players.

To add or replace a photo, open **個人**, tap the bottom-right pencil on your profile card, then tap the pencil on your photo in the editing popup. Photos are stored alongside SQLite in `avatars/<player-id>.webp` and stay attached when players rename themselves.

Small SVG decorations are embedded in the served stylesheet so hats, snowbanks, and other UI art arrive together instead of starting separate late requests. The source SVG files remain editable. The header logo and Huninn font are preloaded; this adds no artificial frontend delay.

## Seasonal appearance

Set `APP_SEASON=default`, `APP_SEASON=christmas`, or `APP_SEASON=newyear`, then restart the server. Christmas is active when unset; production explicitly selects New Year in `k8s/deployment.yaml`. This one setting controls decorations, the welcome greeting, header logo, seasonal installation choices, and push-notification artwork. It is independent of users' Light/Dark/System appearance preference. All versions share the same app functionality and database; no files need to be restored or copied. New Year mode includes the explicit “Happy New Year!” greeting; it does not activate automatically by date.

## Results and payments

Sessions default to **3/1** scoring and a **0.25×** USD multiplier; both are editable. Money equals net points × the session multiplier.

Rankings, player statistics, and trends include reported scores immediately, including active sessions. Open ranking and player pages refresh every five seconds. Unreported results do not count; edits and deletions update the statistics.

Admins settle sessions after all results are complete and points balance to zero. Only settled sessions count toward payment balances. Admins can reopen sessions for corrections, edit names and dates, and remove records. Three-player games and uneven rotation are supported.

Either the payer or recipient can mark a payment complete; admins can manage any payment and record transfers already made outside the suggested plan. Completing a suggested payment preserves every other outstanding arrangement, including after restarts. Partial payments reduce only that arrangement. New balances, manual transfers, overpayments, or cancellations may require a new plan. Cancelled records disappear from payment history and restore outstanding balances. Recording payments does not transfer money or change rankings.

The planner internally prefers transfers of at least $1, redistributing suggested amounts between payers and recipients without changing anyone's exact balance. This is a planning preference, not a user-facing minimum: unavoidable smaller amounts remain payable, and completion, manual recording, amount edits, and reminders accept any positive cent amount. Amounts are never rounded up automatically. Payment completion notifies the recipient when someone else marks it, subject to their notification preferences; recipients do not receive a notification for marking their own receipt.

## Code and assets

| Responsibility                                                                   | Owner                          |
| -------------------------------------------------------------------------------- | ------------------------------ |
| Session forms, saved result rows, settings markup, and session-panel selection   | `public/session-ui.js`         |
| Participation accounting, completed-game ranges, balance checks, and game labels | `public/game-progress.js`      |
| Game choice state, interval selection, and the virtualized horizontal choice row | `public/game-selector.js`      |
| Integer score entry, sign controls, and growing notes fields                     | `public/score-input.js`        |
| Session summary/game tables, pagination, and admin player controls               | `public/session-games.js`      |
| Summary/game table transitions and elastic game-column scrolling                 | `public/session-score-rail.js` |
| Coordinated result-form expansion, collapse, crossfades, and scroll positioning  | `public/score-editor.js`       |
| Dialog dismissal, held presses, popup layers, and background scroll locking      | `public/dialog.js`             |
| Browser history entries, bounded page snapshots, and scroll restoration          | `public/page-history.js`       |
| Route resolution and contextual return destinations                              | `public/router.js`             |
| Page composition, request ownership, and application event handling              | `public/app.js`                |

Shared accounting in `game-progress.js` stays independent of UI rendering. Keep the payment-planning worker, push sender service, database helpers, and early startup scripts separate: they have distinct runtime roles.

- Icon masters: `assets/brand/tile-source.png` and `assets/seasonal/{christmas-2026,newyear-2027}/source/`. Seasonal filenames append `_christmas` or `_newyear` to the default basename. Preserve the default size, silhouette, cream padding and blue base; Apple applies its own mask.
- Rebuild New Year icons with `node scripts/build-newyear-icons.js`; rebuild its layered greeting ornament with `node scripts/build-newyear-greeting.js`. Use `node scripts/build-favicon.js` to package the existing default PNG favicons into their ICO container.
- `scripts/build-share-image.ps1` uses `assets/fonts/Huninn-Regular.ttf`. The website loads only the compressed WOFF2 font. Keep the bundled font and vendor licenses.
- Installation screenshots in `public/install/` are cropped Safari controls and the icon selector. The guide draws tap highlights with CSS; full private screenshots are not stored.
- Edit `styles/input.css`, then run `npm run build:css`. Loading, install-guide and poker-portal classes include dynamic names.
- Historical migrations remain required for existing databases. Change `APP_SEASON` to switch themes; old HTML and service-worker copies are not deployment templates.

## Local development

Requires **Node.js 24+**. In PowerShell:

```powershell
npm ci
$env:ADMIN_PASSWORD = 'your-local-password-at-least-12-characters'
npm start
```

Open [localhost:3000](http://localhost:3000). Local data is stored in `data/mahjong.sqlite`; use `DB_PATH` to select another database.

The Prometheus listener serves [127.0.0.1:9091/metrics](http://127.0.0.1:9091/metrics) by default. It reports HTTP traffic and latency, state response size, SQLite errors, avatar uploads, and Node.js runtime metrics. Under Kubernetes, scrape `mahjong-tracker-metrics.mahjong-tracker.svc:9091` on `/metrics`. The public ingress routes only to the web service.

Storage metrics measure allocated bytes in the database directory and, when `BACKUP_PATH` is set, the backup directory. Kubernetes mounts the backup volume read-only for this measurement. Symbolic links are excluded, and unreadable directories report an unknown value rather than zero.

```sh
npm test           # Run checks
npm run format    # Format files
npm run build:css # Rebuild styles after UI changes
```

Built with Node.js, SQLite, and Tailwind CSS. The rounded Chinese font is [Huninn](public/Huninn-OFL.txt).

## Player search

Player selection and chart search share typo-tolerant name matching. Exact names appear first, then partial matches, then **相近姓名**. Search ignores case, whitespace, and full-width differences. Latin queries of 3–7 letters allow one insertion, deletion, replacement, or adjacent swap; longer names allow two errors when both names have at least eight letters. Chinese names and queries shorter than three letters use exact/partial matching only. Only approximate matches do not prevent creating a distinct player. Duplicate-name validation remains unchanged.

## Announcements

Long-press **個人設定** while in admin mode and choose **管理公告**. Publish a plain-text message with a preview; only one announcement is active at a time. Everyone sees its compact homepage banner. **移除公告** removes it for everyone; **不再顯示** hides that announcement on the current device. Edits retain dismissal, while a newly published announcement appears again. No read tracking is collected.

**同時發送推播** is optional and off by default. It respects the player's **管理員公告** notification preference. Editing or removing an announcement does not send another push.

## Push notifications

Personal settings can enable browser push notifications on the current device. The sender runs inside the app by default and can move to a shared internal service without changing Mahjong event rules. See [setup and service extraction](docs/push-notifications.md) for credentials, the internal API, and deployment details.

## Deployment and backups

Pushing to `main` runs tests, checks styles and manifests, and builds a Docker image. CI starts that exact image as a non-root container with a read-only filesystem, verifies all pages, APIs and public assets, and runs a database backup before publishing it to the public [GitHub Container Registry package](https://github.com/ryanyychen-home/mahjong-tracker/pkgs/container/mahjong-tracker).

Each image is tagged `sha-<full-source-commit>`. After publishing succeeds, the workflow commits its immutable `sha256` digest to [k8s/kustomization.yaml](k8s/kustomization.yaml). Argo CD syncs that commit, and K3s pulls and runs the image. Both the app and daily backup job use the same digest. Application code, migrations, icons and fonts are inside the image; no source ConfigMaps or startup asset assembly are needed.

The workflow uses GitHub's short-lived `GITHUB_TOKEN` to publish and update the deployment file; no personal token is needed. The package must remain public so the cluster can pull anonymously. Pull requests only verify; manually running the workflow on another branch publishes a preview image without changing the live deployment. Deployment commits include `[skip ci]` to prevent a release loop, and a release cannot overwrite a newer commit on `main`.

Run checks and rebuild styles before pushing. Deployment files are in [k8s/](k8s/). Argo CD targets `k8s` directly; render the same configuration locally with `kubectl kustomize k8s`. The admin password is supplied through the cluster's `mahjong-admin` secret, never committed to Git. Database files, backups and secrets are excluded from the image.

To roll back, restore a previously verified image digest in `k8s/kustomization.yaml` and commit it with `[skip ci]`. Argo CD will reconcile that pinned image without building another release. Registry images must be retained for any releases you may need to restore.

- Database storage persists across deployments. Three previous deployment revisions are retained.
- Daily backups run at **3 AM PST / 4 AM PDT**, keeping the **30 newest snapshots** and checking each for integrity.
- Scheduled backups are stored in `/backups` on the dedicated **5 GiB `mahjong-backups` volume**.
- The daily job backs up SQLite. Include the adjacent `avatars/` directory when backing up or moving player photos.
- Before restoring or importing data, back up the current database and stop app writes. Deployment rollback does not restore database contents.

## Announcement formatting

Announcements accept Markdown, including **bold**, emphasis, headings, lists, and links. Paste a full HTTPS URL or use `[安裝教學](/install)` for a labeled tutorial link. All links open in a new tab; the expanded banner, admin view and preview share sanitized rendering. The collapsed banner shows plain readable text. HTML and embedded images are not supported.

Browser Markdown dependencies are committed under `public/vendor/` with their licenses. After upgrading `marked` or `dompurify`, run `npm run vendor:markdown`; `npm run vendor:check` verifies the copies match the installed versions.
