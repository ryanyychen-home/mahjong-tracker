# Pei了U來 麻將館

A mobile-friendly mahjong tracker in Traditional Chinese for recording results, comparing performance, and settling up with friends.

**Live site:** [mahjong.uuchen.dev](https://mahjong.uuchen.dev)

## Features

- **牌局紀錄** — Join sessions, enter net points, participation, and optional 心得 notes, and browse settled history.
- **排行與走勢** — Compare total points, points per game, and cumulative trends.
- **付款與收款** — View outstanding USD balances and a payment plan that minimizes transfers. Zero balances appear in a separate table.
- Remembered player profiles, editable names and Zelle details, and light/system/dark themes.

Players can remove their own results before settlement and leave a session once they have no result recorded. They can rejoin later.

Admins can add existing players to future or live sessions from **加入其他玩家**, without switching their own profile. Added players start without results and must have complete results before settlement. Settled sessions must be reopened before adding players.

Players select a profile without verification. Profile information is public. Admin access is separate and stays with the browser when switching players.

## Results and payments

Sessions default to **3/1** scoring and a **0.25×** USD multiplier; both are editable. Money equals net points × the session multiplier.

Admins settle sessions after all results are complete and points balance to zero. Only settled sessions count toward rankings. Admins can reopen sessions for corrections, edit names and dates, and remove records. Three-player games and uneven rotation are supported.

Senders mark their payments complete; admins can manage any payment and record transfers already made outside the suggested plan. Cancelled records disappear from payment history and restore outstanding balances. Recording payments does not transfer money or change rankings.

## Local development

Requires **Node.js 24+**. In PowerShell:

```powershell
npm ci
$env:ADMIN_PASSWORD = 'your-local-password-at-least-12-characters'
npm start
```

Open [localhost:3000](http://localhost:3000). Local data is stored in `data/mahjong.sqlite`; use `DB_PATH` to select another database.

```sh
npm test           # Run checks
npm run format    # Format files
npm run build:css # Rebuild styles after UI changes
```

Built with Node.js, SQLite, and Tailwind CSS. The rounded Chinese font is [Huninn](public/Huninn-OFL.txt).

## Deployment and backups

Pushing to `main` deploys through the existing K3s / Argo CD setup. Run checks and rebuild styles before pushing. Deployment files are in [k8s/](k8s/) and [kustomization.yaml](kustomization.yaml). The admin password is supplied through the cluster's `mahjong-admin` secret, never committed to Git.

- Database storage persists across deployments. Three previous deployment revisions are retained.
- Daily backups run at **3 AM PST / 4 AM PDT**, keeping the **30 newest snapshots** and checking each for integrity.
- Backups are stored in `/backups` on the dedicated **5 GiB `mahjong-backups` volume**. They remain on the same server; no off-server backup is configured.
- Before restoring or importing data, back up the current database and stop app writes. Deployment rollback does not restore database contents.

The confirmed 2026 historical data is in [imports/legacy-2026.csv](imports/legacy-2026.csv). The [import script](scripts/import-legacy-2026.js) supports `--dry-run` for review before `--apply`.
