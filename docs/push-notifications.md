# Push notifications

The default is an embedded sender in the existing Mahjong process and pod. No new
K3s node, namespace, database server, or public endpoint is required. Delivery is
asynchronous. An unconfigured app continues to work with push disabled.

## Boundaries

- `src/notifications.js`: Mahjong events, recipient selection, player preferences,
  device identity, transactional outbox, and local/HTTP adapter.
- `src/push/sender.js`: generic per-app device subscriptions, durable delivery
  queue, deduplication, retries, expiration, and Web Push transport. It knows
  nothing about Mahjong's schema or business rules.
- `src/push/service.js`: standalone internal HTTP server using that exact sender.
- `public/push-settings.js` and `public/sw.js`: permission/subscription and visible
  notifications. The service worker does not cache the application or intercept
  navigation requests.

Personal settings contain device opt-in and player-wide category switches:

| Category     | Default |
| ------------ | ------- |
| 被加入牌局   | On      |
| 我的成績異動 | On      |
| 我的牌局結算 | On      |
| 所有牌局結算 | Off     |
| 我的付款紀錄 | On      |
| 有人催款     | On      |
| 我的排名變動 | Off     |

Category switches are disabled and grayed out when this device is off or cannot receive push. Saved category preferences are preserved when the device is turned back on. There is no
new-session broadcast category. Overlapping personal/all-session preferences
produce one notification. Self-initiated session/result/payment changes are
excluded. Automatic ranking alerts are personal and may include the admin who
settled the session. Automatic notification content excludes amounts, Zelle details, and notes. Manual payment reminders include the verified amount from the current transfer plan.

When a payer or admin marks a payment complete, the recipient receives
`付款已標記完成` with the payer's name and a link to `/payments#plan`, subject
to the recipient's `payments` preference. A recipient can still mark receipt;
that action notifies the payer and excludes the recipient themselves. Repeated
confirmation of the same request does not queue another notification. Completion
and its notifications commit together. Small payments and reminders use the same
rules as other amounts; the planner's internal preference for larger transfers
does not restrict user-entered payments or appear in notification text.

Ranking alerts use the overall lifetime **points** ranking, including live reports,
matching the default rankings page. They are evaluated only on settlement against
the previous settlement snapshot. Enabling the setting establishes a fresh
personal baseline; initial/unranked entries do not generate historical alerts.
Ties share competition ranks. Messages use `排名上升 3 名，到第 5 名` or the equivalent
下降 wording; unchanged ranks, dollar rankings, and other statistics do not notify.

Incoming payment rows have a bell for the selected payee only. A confirmation
queues a reminder to the payer (`UU 提醒你結清 $2.50`) linking to `/payments#plan`.
The backend revalidates the current plan and selected payee and requires the
payer's reminder preference and an enabled device. Reminder delivery is queued,
not guaranteed. Failed validation consumes no cooldown. A persistent, atomic
24-hour cooldown applies per payer/payee pair, including concurrent requests and
server restarts. Payments already recorded or removed from the plan cannot be
reminded. Admin status does not bypass payee ownership.

`POST /api/notifications/preferences` accepts `{playerId, category, enabled}`;
`GET /api/notifications` returns the category map and device state. The manual
`POST /api/payments/remind` uses `{playerId, payerId, payeeId, amountMicros, revision}`
from the current payment plan. Settings, baselines, reminder timestamps and the
outbox remain in Mahjong's database when the generic sender is extracted.

## Enable embedded mode

Use Node 24. Generate a VAPID pair **once** with `npm run push:keys`. Store both
keys securely; do not commit the output. Set:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT`, an actual contact such as `mailto:admin@example.com`
- `PUBLIC_ORIGIN`, the app's HTTPS origin

The deployment accepts optional Secret `mahjong-push` keys `public-key`,
`private-key`, `subject`. Provision it separately before enabling push; credentials
are not generated or deployed by a source change. Preserve this key pair when
moving the sender, or browsers must resubscribe.

Open personal settings, turn on the **推播通知** switch, accept the browser permission, then use
**測試**. On iPhone/iPad this must be done from the installed Home Screen app;
normal Safari tabs cannot subscribe. HTTPS is required except localhost. Real
notification delivery must be checked on the target devices.

Enable/disable applies to the current device. A device has one selected player.
Switching players clears its server binding and queued deliveries; the new player
must explicitly enable notifications. Admin login rotates the session token while
preserving the notification device identity. Browser permission itself remains
until revoked in browser settings. Category preferences follow the selected player
across all enabled devices; turning off a device does not reset those preferences.

Announcements are always visible in-app regardless of push preferences. Admins may explicitly send a push while publishing; editing/removing does not resend it. The push opens the specific active announcement, or explains that it has been replaced/removed.

The app uses its existing shared-player identity model, not private user accounts.
Do not add sensitive push content without introducing stronger authentication.

## Extract into a shared service

1. Stop the embedded app while migrating. Copy `push_bindings`, `push_commands`,
   and `push_jobs` with their indexes into a separate SQLite database. Do not copy
   Mahjong's tables. Keep the Mahjong outbox in its application database. Retain
   database permissions and backup protection: subscriptions are credentials.
2. Run the same container with command `node src/push/service.js`, one replica,
   `Recreate` strategy, persistent `/data`, `PUSH_DB_PATH=/data/push.sqlite`,
   `PUSH_APPS_FILE=/run/secrets/push/apps.json`, and `PORT=3001`. Mount config from a
   Kubernetes Secret, never a ConfigMap or source file. The JSON maps a stable app
   ID to its origin, token (random 32+ characters), and VAPID credentials:

   ```json
   {
     "mahjong": {
       "origin": "https://mahjong.example.com",
       "token": "REPLACE_WITH_A_RANDOM_32_PLUS_CHARACTER_SECRET",
       "vapid": {
         "subject": "mailto:admin@example.com",
         "publicKey": "EXISTING_PUBLIC_KEY",
         "privateKey": "EXISTING_PRIVATE_KEY"
       }
     }
   }
   ```

3. Place it in e.g. namespace `notifications` behind ClusterIP Service
   `push-sender`, port 3001, with `/health` probes. No Ingress. Restrict ingress with
   NetworkPolicy to approved application pods/namespaces. Allow DNS and outbound
   HTTPS for browser push providers. Use the verified GHCR image digest. Node
   affinity is optional if a separate VM/node is desired; a namespace is an
   isolation boundary, not a machine.
4. Configure Mahjong with `PUSH_SENDER_URL=http://push-sender.notifications.svc.cluster.local:3001`,
   `PUSH_SENDER_TOKEN` from a Secret, and the unchanged `VAPID_PUBLIC_KEY`. Remove
   the private key from Mahjong. Its outbox retries while the service is offline.
5. Add another app with a separate token, origin, and VAPID pair. It may reuse
   recipient/device IDs safely: every table and command is scoped by the app
   resolved from its bearer token. Browsers never receive this token or call the
   sender directly. Configure trusted internal transport (or service-mesh mTLS)
   for bearer credentials.

### Internal API

`POST /v1/commands`, `Authorization: Bearer <app token>`, JSON. Maximum 64 KiB.
Each command includes a unique `id` (UUID recommended); retries reuse the same ID.
Successful calls return `{"ok":true}` for both new commands and duplicates.

```json
{
  "id": "uuid-1",
  "type": "bind",
  "device": "device-id",
  "recipient": "player-id",
  "subscription": { "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } }
}
```

```json
{
  "id": "uuid-2",
  "type": "publish",
  "recipients": ["player-id"],
  "payload": {
    "title": "Session updated",
    "body": "Open the app for details.",
    "url": "/sessions/session-id"
  }
}
```

```json
{ "id": "uuid-3", "type": "unbind", "device": "device-id" }
```

Send binding and publish commands in order from a durable application outbox.
Unknown/invalid requests return 400; invalid credentials 401; unknown route 404.
Notification URLs must match the configured app origin. Push endpoints are
restricted to supported Apple, Mozilla, Google, and Windows provider hosts.
Add another provider deliberately with tests if needed; arbitrary URLs are rejected.

The app outbox expires publish requests after 24 hours; delivery jobs expire one
hour after acceptance. The sender retries network/429/5xx failures with bounded
backoff, deletes 404/410 subscriptions, and drops permanent errors. Receipts last
seven days. Delivery is **at least once**: a crash after provider acceptance may
cause a duplicate; notification tags reduce duplicate display. Remote binding
changes take effect when replayed from the outbox, so previously sent or in-flight
notifications cannot be recalled. No ordering guarantee across different apps.

SQLite supports one sender replica on its PVC. For horizontal replicas, replace
storage/queue ownership with a shared database and atomic job leases. No Mahjong
business rules need to change. Back up sender data separately after extraction;
embedded mode uses the app's existing SQLite backup.
