This guide is for people who make an app and want it to work with Illarin. Someone links your app to their account, sends works to it from Illarin, and sees when a work in the app has a new version. No registration or key is needed. If the API does something else than this guide says, write to [team@illarin.com](mailto:team@illarin.com).

Every path starts at the address of the Illarin site and includes `/api`. The API has its own names for two things. A linked app is a `connectedApp`, and a delivery, which is a work on its way to an app, is a `send`.

## What your app keeps

Keep one record for each copy of your app and each Illarin account it is linked to:

- the address of the Illarin site, since there can be more than one
- the ID of the link, from `connectedApp.id`
- the permissions as you last read them
- the access token and its end date
- the refresh token
- the capabilities you last sent

Keep the record when your app updates. A new version of your app doesn't need a new link. Keep the ID of the link even after the link is lost, because [linking again](#unlink-and-link-again) uses it.

Store tokens in the system's credential store where there is one. On a server, use a file that only the app's own account can read. Keep tokens out of logs, addresses, crash reports and exported settings.

Each copy of your app links on its own. Never ship a token with your app, and clear the record when someone clones a profile, a container or a virtual machine.

## Security model

Illarin knows who approved a link. It doesn't check who made the app. The names your app sends are shown to the person as they are, so never treat a name as proof of anything.

Send a code or token only to the exact address that issued it. Use HTTPS for everything except the callback on the person's own computer. Treat every code and token as text with no meaning, and make your own random values with a cryptographic generator.

Whoever holds an access token can act as your app until the link ends. Say so in your app if it stores tokens where other programs can read them.

### Requests from a browser

Apps that run in a browser can call these addresses from any site:

- `requests`, `poll`, `authorizations`, `token` and `refresh` under `/api/v1/connect/`
- `/api/v1/connected-apps/me`
- `/api/v1/sends/collect`
- `/api/v1/library/sync`
- `/api/v1/works/<workId>/receive`
- the `/send/<id>/export` file addresses a delivery comes with

Use `credentials: "omit"`. Illarin's cookies never sign in an app. Your scripts can read the `Retry-After`, `Content-Disposition` and `X-Illarin-Format` response headers. Every other address refuses requests from other sites.

## Implementation order

1. Decide where the record is stored.
2. Pick the permissions and formats your app needs.
3. Link through the browser on the same computer. Add linking by code only if your app can run where that is impossible.
4. Receive deliveries, one check at a time. Say what arrived and what didn't.
5. Report your library.
6. Unlink, and link again with the old link's ID.
7. Go through the [checklist](#conformance-checklist).

## Describe your app

Both ways of linking start with the same description:

```json
{
  "appName": "Paper Lantern",
  "name": "studio workstation",
  "appVersion": "4.2.0",
  "protocolVersion": 1,
  "capabilities": ["org.example.paperlantern:media-sidecars"],
  "acceptedFormats": ["example_bundle_v2", "example_bundle_v1"],
  "permissions": ["work:receive"]
}
```

| Field | What it holds |
| --- | --- |
| `appName` | The app's name, 1 to 64 printable characters. Never change it, because Illarin compares it when someone links again. |
| `name` | A name for this copy, so its owner can tell two apart. Same limits. |
| `appVersion` | Your app's version, up to 64 characters. Optional. |
| `protocolVersion` | Always `1`. |
| `capabilities` | What your app can do beyond reading files, each written as your own domain reversed, a colon and a name. Send `[]` if there are none. |
| `acceptedFormats` | The formats your app opens, best first. Send `[]` if there are none. |
| `permissions` | What your app asks for. May be `[]`. |
| `replaces` | The ID of the link this one replaces. Optional. See [linking again](#unlink-and-link-again). |

`capabilities` and `acceptedFormats` hold up to 32 different values of up to 64 characters each. The whole request can be 4 KiB. Illarin refuses fields it doesn't know, and your app has to ignore fields it doesn't know in a response, because new ones are added.

The `example_*` formats here are made up. The real ones are the `downloads[].format` values of works on Illarin. Name only the formats your app really opens. A name Illarin doesn't know is kept and does nothing.

### Permissions

- `work:receive` is shown as **Deliveries**. Works the person sends from Illarin arrive in your app.
- `library:sync` is shown as **Library**. Illarin sees which works your app has and tells the person when one has an update.

Ask only for what you use. When someone links your app, deliveries start on and the library starts off, each only if it was in your `permissions`. The person can change both before linking and at any time later.

So the permissions you have can differ from the ones you requested. Read `permissions` from `GET /api/v1/connected-apps/me` before you check for deliveries, or at least every few minutes:

- **A permission was turned off.** Your access keeps working. A request that needs the permission answers `403`. Show the person what is off, and keep reading `connected-apps/me` so that you notice when it is back on. When the library is turned off, Illarin forgets what you reported, so send your whole library when it is back on.
- **A permission was turned on.** Your access token stops, so the next request answers `401`. [Renew once](#when-a-request-answers-401) and go on.

## Same-device browser authorization

This is the normal way to link an app that runs on the person's own computer. Your app opens the browser, the person approves, and the browser brings the answer back to your app.

### 1. Prepare the callback and PKCE values

Listen on `127.0.0.1` or `::1` on a free port and choose one path. Illarin accepts only these two forms:

```text
http://127.0.0.1:<port>/<path>
http://[::1]:<port>/<path>
```

It refuses `localhost`, other addresses, a missing port, and anything with a user name, query or fragment.

Make three values:

- a verifier of 43 to 128 characters, using letters, digits, `-`, `.`, `_` and `~`
- a state of 32 to 128 of the same characters
- the challenge, made from the verifier:

```text
BASE64URL-NO-PADDING(SHA256(ASCII(code_verifier)))
```

Keep the verifier and state in memory. Never put the verifier in an address.

### 2. Start authorization

```http
POST /api/v1/connect/authorizations
Content-Type: application/json

{
  "appName": "Paper Lantern",
  "name": "studio workstation",
  "appVersion": "4.2.0",
  "protocolVersion": 1,
  "capabilities": [],
  "acceptedFormats": ["example_bundle_v2"],
  "permissions": ["work:receive"],
  "redirectUri": "http://127.0.0.1:49152/illarin/callback",
  "state": "q7Jm2vXc9RtLw4ZbN8sKd1HfGy6PaUe3",
  "codeChallenge": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  "codeChallengeMethod": "S256"
}
```

The answer holds `authorizationUrl` and `expiresAt`, five minutes away. Open the address in the person's own browser, not in a view inside your app, and don't log it.

The answer also holds a `userCode`. Ignore it and don't show it. The person has no code to type here.

### 3. Validate the loopback callback

If the person approves, the browser opens your callback with `code` and `state`. If they refuse, it comes with `error=access_denied` and `state`.

1. Accept only the path you opened.
2. Compare `state` with your own, in constant time.
3. Refuse missing, repeated or extra parameters.
4. Stop listening after one answer or when the time is up.

### 4. Exchange the code

```http
POST /api/v1/connect/token
Content-Type: application/json

{
  "authorizationCode": "<code from the callback>",
  "codeVerifier": "<your verifier>",
  "redirectUri": "http://127.0.0.1:49152/illarin/callback"
}
```

The code works once. If anything doesn't match, the answer is `400` with `invalid_grant`, and you start over.

## Headless device fallback

Use this when a browser can't reach your app, such as on a server or inside another site's page. The person types a short code on Illarin.

It borrows from the OAuth device flow, RFC 8628, but an OAuth library won't fit. There is no client ID or `grant_type`, and the answers are the ones listed here.

### 1. Start the device request

```http
POST /api/v1/connect/requests
Content-Type: application/json

{
  "appName": "Paper Lantern",
  "name": "render box",
  "protocolVersion": 1,
  "capabilities": [],
  "acceptedFormats": ["example_bundle_v2"],
  "permissions": ["work:receive"],
  "replaces": "3f0c2b7e-5d1a-4c86-9b42-7e6a1d8f0c35"
}
```

The answer holds `deviceCode`, `userCode`, `verificationUrl`, `expiresAt`, ten minutes away, and `interval` in seconds.

Show the code and the address. Keep `deviceCode` to yourself. Tell the person to approve only a link they started.

### 2. Poll with finite requests

```http
POST /api/v1/connect/poll
Content-Type: application/json

{"deviceCode":"<your device code>"}
```

Ask again after each interval. These are ordinary requests that answer at once.

| Answer | What it means | What to do |
| --- | --- | --- |
| `200`, `status: pending` | No decision yet | Wait for the interval |
| `200`, `status: connected` | Linked | Save the tokens |
| `400`, `access_denied` | The person refused | Stop |
| `400`, `expired_token` | Ten minutes passed | Stop, and offer to start over |
| `404` | The code is unknown or was used | Stop |
| `429`, `slow_down` | You polled too soon | Wait for `Retry-After`, and use it as the interval from now on |
| Another `429` | Too many requests from your address | Wait for `Retry-After` |
| No answer | Unknown | Try again, waiting longer each time |

## Keep the link

Both ways of linking end with the same answer:

```json
{
  "accessToken": "ia1.…",
  "accessTokenExpiresAt": "2100-01-01T00:00:00Z",
  "refreshToken": "ir1.…",
  "connectedApp": {
    "id": "…",
    "permissions": ["work:receive"]
  }
}
```

Send the access token with every request, never in an address:

```http
Authorization: Bearer ia1.…
```

**Access lasts until the link ends, and you don't have to renew it.** `accessTokenExpiresAt` is in 2100 so that apps made when access ran out never try. A link ends when the person unlinks your app, when your app unlinks itself, when another link replaces it, or when your app hasn't contacted Illarin for a year.

### When a request answers 401

Your access token no longer works. The link may still be there. Renew once:

```http
POST /api/v1/connect/refresh
Content-Type: application/json

{"refreshToken":"ir1.…"}
```

- **`200`.** Save both new tokens before you use either. Then repeat your request once.
- **`401`.** The link is over, or the person's account is suspended. Stop all work for it, delete the tokens, keep the link's ID, and tell the person that Illarin is no longer linked and how to link it again.
- **Anything else, or no answer.** Keep the link and both tokens, and try again later with the same refresh token. This covers a dropped connection, `429`, `502` and `503`, and your app closing halfway.

Trying again is safe. The old tokens keep working until one of the new ones is used for the first time. After that the old refresh token is spent, and using it ends the link, because it looks stolen. So only one part of your app may renew at a time, and no part may go on using a saved copy of old tokens.

This happens in two cases: the person turned a permission on, or your app was linked before access lasted and has reached its old end date. Such a link renews once and then lasts.

### Errors and limits

Errors are JSON with the reason in `error`. For `429` and `503`, wait for `Retry-After` seconds. After any other failure, wait longer each time, with some randomness, up to about a minute.

## Unlink and link again

When someone unlinks Illarin inside your app, tell Illarin:

```http
DELETE /api/v1/connected-apps/me
Authorization: Bearer ia1.…
```

`204` means the link is over. The tokens stop at once, waiting deliveries are dropped, and Illarin forgets what your app reported. Works already in your app stay there. `401` followed by a refused renewal means that the link was already over.

If Illarin can't be reached, unlink in your app anyway and tell the person to unlink it in their Illarin settings too.

When someone links again, send the old link's ID as `replaces` when you start, in either way of linking. The page then offers to replace the old link, and the person can decline. When they accept, the old link ends, and its waiting deliveries and library move to the new one. Without `replaces` the person can end up with your app listed twice, and works sent to the old one never arrive.

An ID is ignored if that link is already over, belongs to another account or was made under another `appName`. You can always send the last one you have.

## Update capabilities after an app release

When a new version of your app opens more formats or can do more, say so:

```http
PUT /api/v1/connected-apps/me
Authorization: Bearer ia1.…
Content-Type: application/json

{
  "appVersion": "4.3.0",
  "protocolVersion": 1,
  "capabilities": ["org.example.paperlantern:media-sidecars"],
  "acceptedFormats": ["example_bundle_v2", "example_bundle_v1"]
}
```

This replaces the whole description, so send all of it. Names and permissions can't be changed here. If the new version needs another permission, ask the person to turn it on in their Illarin settings.

## Add a new file type

An app that reads a file type Illarin already writes needs nothing from us. List that type in `acceptedFormats`, under the app's own name.

If your app has its own file type, write to [team@illarin.com](mailto:team@illarin.com). Illarin has to learn to read or write it, so send:

- a sample file you made up, with nothing private in it
- how the file is laid out, or a link to where that is described
- a way to try the app, so that we can open what Illarin writes

Once it's added, its name appears in the `downloads[].format` values of the works that can be written in it. Unknown names in `capabilities` and `acceptedFormats` are kept and do nothing.

## Receive deliveries

Someone presses **Send** on a work's page and the work waits for your app. Illarin never calls your app. Your app asks, and needs the `work:receive` permission:

```http
POST /api/v1/sends/collect
Authorization: Bearer ia1.…
Content-Type: application/json

{
  "acknowledge": ["0b8f5c1e-2a47-4d39-8e60-5c7d9a1b3f24"],
  "failed": [
    {"id": "9d2e7a60-6c3b-4f18-a5d7-1e8b4c0f9a73", "reason": "The disk is full."}
  ]
}
```

`acknowledge` lists the deliveries your app has saved since its last check. It is required, so send `[]` when there are none. `failed` lists the ones it couldn't save, and can be left out. Each holds up to 32, and the whole request can be 4 KiB.

Illarin holds the request for up to 30 seconds, so let yours wait at least 40. It answers `200` as soon as there is something, and `204` when there was nothing. Then ask again. More than 400 checks an hour are refused with `429`. If two parts of your app ask at once, the earlier one gets `204`.

```json
{
  "sends": [
    {
      "id": "…",
      "workId": "…",
      "versionNumber": 4,
      "type": "character",
      "name": "…",
      "format": "example_bundle_v2",
      "label": "Example bundle",
      "queuedAt": "2026-12-23T18:30:00Z",
      "leaseExpiresAt": "2026-12-23T18:45:00Z",
      "files": [
        {"type": "export", "url": "https://…/send/…/export?expires=…&signature=…"},
        {"type": "picture", "url": "https://…/media/…", "mediaId": "…",
         "role": "expression", "isCover": false}
      ]
    }
  ],
  "takedowns": []
}
```

One answer holds up to 10 deliveries. `takedowns` is explained under [takedown notices](#takedown-notices).

### Save what arrived

1. Fetch the `export` file with an ordinary `GET` and no token. That is the work, written in `format`. The addresses stop working at `leaseExpiresAt`, 15 minutes later.
2. Fetch the pictures if you need them. The list includes pictures that are already inside the file. It leaves out pictures from the work's notes, and gallery pictures the creator keeps out of downloads.
3. Save the work with its `workId` and `versionNumber`. A higher number later means that there is a newer version.
4. Save the delivery's `id`, and name it in your next check.

**Finish everything you were handed before you check again.** Your next check is how Illarin learns what happened to it. Name a delivery in `acknowledge` only when the work is safely stored. If the same `id` arrives twice, don't save it twice. Acknowledge it again.

`format` is the first of your `acceptedFormats` that Illarin can write for the work. If there is none, it can be `raw`, which is the file as its creator uploaded it. Report a `raw` file as failed if your app can't open it.

**If the `export` address answers `404`,** the delivery changed after your check. Often a newer version came out first. Report nothing. Your next check brings the newer version, if there is still something to deliver.

Someone who sends their own work gets their latest edits, published or not, under the number of the published version. A work that was never published arrives as version 1. Save the file you were sent even when you already have that number.

A delivered `preset_lumiverse` file can hold private prompts, marked `sealed`. The person may read them in your app. Leave their text out of anything your app exports.

### When a delivery fails

If your app couldn't save a work, name it in `failed` with a reason. The person reads your words on Illarin, so write one short sentence that tells them what is wrong. Illarin keeps the first 200 characters.

What Illarin does on your next check with each delivery you don't acknowledge:

| What happened | What Illarin does |
| --- | --- |
| You named it in `failed` | Counts a failed try and offers it again after a minute |
| You opened its file and didn't mention it | The same, without a reason |
| You never opened its file | Offers it again, because its answer may have been lost. This isn't a failed try |

After three failed tries Illarin stops and tells the person. It also stops after five offers in a row whose file was never opened. If you acknowledge a delivery after Illarin has stopped, it still counts as arrived.

A delivery waits 30 days for your app. After that the person is told that it didn't arrive. They can also cancel it, and a work that is taken off Illarin is no longer delivered.

Illarin remembers which version of a work it delivered, so the work's page can offer an update even if your app doesn't report its library.

### Install extensions

An extension is only sent to an app that says it can install it. Name the capability `chat.lumiverse:extension-install` for Spindle extensions or `app.sillytavern:extension-install` for SillyTavern ones, and accept the format `extension_spindle` or `extension_sillytavern`. If you drop the capability later, deliveries already waiting fail.

The file is the developer's own archive, unchanged. The manifest is at its top or inside the one folder that holds everything.

Naming the capability is a promise to follow the [extension install checklist](#extension-install-checklist). In short, a new extension starts switched off and asks for its permissions, an update asks only about new permissions, and an extension from another source is never replaced. If the library is shared, report the extension once it is installed. If it isn't, install extensions anyway.

## Report your library

With `library:sync`, tell Illarin which of its works your app holds. The person then sees what is in your app, and your app learns what has a newer version:

```http
POST /api/v1/library/sync
Authorization: Bearer ia1.…
Content-Type: application/json

{
  "snapshot": false,
  "appVersion": "4.3.0",
  "entries": [
    {"workId": "5a3d8e17-9b04-4c62-b7f1-2d6c0e9a8b45", "versionNumber": 4},
    {"workId": "c1f7b290-3e8d-4a56-8d13-6b9e4f0a7c28", "versionNumber": 1}
  ],
  "removed": ["e84a6d03-7c15-4b9f-9a2e-0f3b5d7c1e96"]
}
```

Report every kind of work, not only some. Use the `workId` and `versionNumber` that came with the delivery.

- **`snapshot: false`** adds and updates `entries` and takes away `removed`. Send it when something changes.
- **`snapshot: true`** is your whole library. Works you reported before and leave out now are taken away. Leave `removed` out. A delivered work that was deleted before you ever reported it is only forgotten when you name it in `removed`. Send it now and then, once an hour at most, so that a missed change repairs itself.
- **`versionNumber`** can be left out if you don't know it. Illarin then uses the version it delivered, or else the newest one.
- **`appVersion`** is your app's version. Send it every time. An extension's page lists the app versions it is installed on, once five apps report the same one.

One report can hold 2,000 entries, 2,000 removals and 256 KiB. Illarin takes 120 changes and 24 snapshots an hour.

```json
{
  "accepted": 2,
  "removed": 1,
  "ignored": 0,
  "entries": [
    {"workId": "…", "versionNumber": 5, "notes": "Added another greeting."},
    {"workId": "…", "versionNumber": 1, "notes": ""}
  ],
  "takedowns": []
}
```

| Field | What it holds |
| --- | --- |
| `accepted` | How many entries were recorded |
| `removed` | How many were taken away |
| `ignored` | How many couldn't be recorded, such as a deleted work |
| `entries` | The newest published version of every work in your library, with what the creator wrote about it |
| `takedowns` | Extensions that were [taken down](#takedown-notices) |

### Show available updates

`entries` in the answer covers your whole library, even when your report was empty. Compare each number with the one you have. A higher one is an update, and `notes` says what is new in it. Deleted, taken down and unpublished works are missing from the list.

To get the update, ask for it:

```http
POST /api/v1/works/<workId>/receive
Authorization: Bearer ia1.…
```

This needs `work:receive`. It answers `202` with the `id` of a delivery to your app, which then comes with your next check like any other. If one was already waiting, you get that one. `404` means that the work can't be sent any more, and `409` that your app can't open it or too many works are waiting.

Ask before replacing a copy the person has edited, and keep the old copy. After updating, report the number that came with the delivery, because an even newer version may have come out.

### Takedown notices

When staff take down an extension your app has reported, the next check or library report says so:

```json
{"accepted": 0, "removed": 0, "ignored": 0, "entries": [],
 "takedowns": [{"workId": "…", "name": "Quiet Toolbox",
                "takenDownAt": "2026-09-14T06:00:00Z"}]}
```

Each notice comes once, so save it. Show the person which extension it is and let them decide what to do with it. Only extensions have notices, because only they run code.

## Conformance checklist

Linking:

- The person approves in their own browser, with S256 PKCE, a random state and an exact callback on `127.0.0.1` or `::1`.
- The callback refuses a wrong state, a wrong path, a missing code and a second answer.
- Linking by code follows the interval and stops at every final answer.
- `capabilities` and `acceptedFormats` are always sent, even when empty.
- Two copies of your app can link, update and unlink without touching each other.

Keeping the link:

- Tokens are stored safely and never appear in logs or addresses.
- A dropped connection, a `502` or closing the app during a renewal doesn't lose the link. Only a `401` to a renewal does.
- The person is told when the link is lost.
- Only one renewal runs at a time, and both new tokens are saved before either is used.
- Permissions are read from Illarin, and a permission that comes back on is noticed without a restart.
- Unlinking tells Illarin, and linking again sends the old ID.

Deliveries and library:

- One check runs at a time, and the next one waits until everything handed over is finished.
- A delivery is acknowledged only when the work is stored. The same one arriving twice is saved once.
- A work that can't be saved is reported with a reason. A file that answers `404` isn't.
- Every kind of work your app holds is reported, with its version.
- An edited copy is never replaced without asking.
- Response fields your app doesn't know are ignored.
- An app that installs extensions passes the list below.

### Extension install checklist

Declaring:

- The app names `chat.lumiverse:extension-install` or `app.sillytavern:extension-install` only in a version that passes every item here.
- It accepts the matching format, `extension_spindle` or `extension_sillytavern`.
- It installs what it receives even if the library isn't shared, and doesn't ask for the library again each time.

Installing:

- The manifest is read from the top of the archive or from the one folder that holds everything, and what is in that folder gets installed.
- Every extension is saved together with its `workId`.
- A new extension is installed switched off.
- Before it first runs, the person approves every permission its manifest lists.
- An update stays on if the extension was on, and keeps the permissions it had.
- An update asks only about permissions that are new in its manifest.
- An update keeps the extension's saved data, whether the new permissions are approved or not.
- A delivery never replaces an extension from another source, such as a clone, a copy made by hand or another work on Illarin. The installed one stays as it is.
- When that happens, the person sees both extensions and where each came from.
- Such a delivery is reported as failed, with that reason, and never acknowledged.

Reporting:

- If the library is shared, an extension is reported when it is installed, updated or removed.
- Every report carries `appVersion`.
- A takedown notice is saved and shown to the person with the extension's name.
- The extension stays as it is until the person decides.

## Apps made before the new site

An app made for the earlier version of this guide has to change these things:

- **Old names no longer work.** They are in the table below.
- **Don't delete the link when a renewal fails.** Only a `401` to the renewal means that it is over. A link made before the new site renews once more, at its old end date.
- **Finish what you were handed before you check again.** A work you opened and didn't acknowledge by the next check counts as a failed try. Earlier, it came back after 15 minutes.

These are new, and your app works without them: `failed` when checking for deliveries, `replaces` when linking, and `DELETE /api/v1/connected-apps/me`.

### Compatibility names

| Old name | New name |
| --- | --- |
| `/api/v1/assets/…` | `/api/v1/works/…` |
| `/api/v1/link/…` | `/api/v1/connect/…` |
| `/api/v1/instances`, `/api/v1/instances/me` | `/api/v1/connected-apps`, `/api/v1/connected-apps/me` |
| `/api/v1/deliveries/collect` | `/api/v1/sends/collect` |
| `/delivery/<id>/export` | `/send/<id>/export` |
| `applicationName`, `instanceName`, `applicationVersion` | `appName`, `name`, `appVersion` |
| `acceptedTargets` | `acceptedFormats` |
| `scopes` | `permissions` |
| `asset:receive` | `work:receive` |
| `instance`, `instanceId`, `linkedAt` | `connectedApp`, `connectedAppId`, `connectedAt` |
| `status: linked` | `status: connected` |
| `deliveries` | `sends` |
| `assetId`, `kind`, `contentGeneration`, `artifacts` | `workId`, `type`, `versionNumber`, `files` |
| `withheld`, `withheldAt` | `takedowns`, `takenDownAt` |
| `X-Illarin-Export-Target` | `X-Illarin-Format` |
