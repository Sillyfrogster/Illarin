# Self-hosting Illarin

This directory contains a reference deployment for running Illarin on one Linux
host with Docker Compose. It is not tied to a hosting provider. Adapt the edge
proxy, DNS, registry, monitoring, and backup destination to suit the environment
you operate.

> [!WARNING]
> The production stack is an operator starting point, not a managed service.
> Review every example value, protect the host, and prove that a backup can be
> restored before serving real data.

## Architecture

Traffic should reach a TLS-terminating reverse proxy before it reaches Illarin:

```text
Internet -> DNS and TLS proxy -> Illarin gateway -> web and API -> PostgreSQL
```

Character archives can be as large as the storage their owner has left. The proxy
in front must not limit request bodies or keep them in memory; the gateway and
API apply the limits.

The Compose stack runs PostgreSQL, the Go API, the Next.js site, an internal
nginx gateway, and Umami for page view counts. Uploaded blobs remain on the
host. nginx may serve a blob only after the API authorizes it with
`X-Accel-Redirect`.

Illarin answers at `SITE_URL`. The blog lives under `/blog` with the rest of the
site. A hostname beginning with `blog.` is only a permanent redirect to that
path, so old post addresses keep working.

A separate `photos` container opens each published theme in its own app and
photographs it. It holds copies of Lumiverse and SillyTavern, is built on the
host from `photos/`, and has no network. The API reaches it through a socket
file they share. The site runs without it, and new themes then have no photos.

Umami counts page views and referrers without cookies. The site loads its
tracker from `/stats/script.js` and sends views to `/stats/api/send`. Its
dashboard answers only on a hostname beginning with `analytics.`, such as
`analytics.illarin.example`. Umami keeps its tables in an `umami` schema in the
same database and logs in with its own role, and a small `analytics-retention`
service deletes its rows older than 30 days every night.

The included deployment has these current integration requirements:

- a container registry that holds `illarin-api` and `illarin-web` images tagged
  with full Git commit SHAs;
- an SMTP relay or Microsoft Graph application credentials for account email;
- an off-host, restic-compatible repository for production backups.

Discord sign-in is optional. NPMPlus is also optional: `compose.npmplus.yaml`
only joins the gateway to an existing NPMPlus network when `NPMPLUS_NETWORK` is
set. Another reverse proxy can forward to the configured gateway address and
port instead.

## Prerequisites

- a Linux host with Docker Engine, the Docker Compose plugin, `flock`, and SSH;
- three DNS names, the site and its `blog.` and `analytics.` subdomains, and
  a TLS-terminating reverse proxy that forwards all three to the gateway;
- a GitHub fork or another way to build and publish both application images;
- SMTP or Microsoft 365 credentials;
- 4 GB of disk for the theme photo image, and 2 GB of memory while it takes photos;
- enough persistent storage for PostgreSQL, uploads, image replacement, and the
  configured free-space reserve.

## Configure the host

Copy `ops/production.env.example` to `/etc/illarin/production.env`, set its mode
to `600`, and replace every placeholder. Keep secret files outside the checkout:

```bash
sudo install -d -m 0750 /etc/illarin/secrets
sudo install -o 10001 -g 10001 -m 0400 microsoft-365-client-secret \
  /etc/illarin/secrets/microsoft-365-client-secret
sudo install -o 10001 -g 10001 -m 0400 restic-password \
  /etc/illarin/secrets/restic-password
```

The containers run as user 10001 and can only read secrets that user owns.

`ILLARIN_IMAGE_REGISTRY` is the namespace before the image name. For a GitHub
fork owned by `example`, use `ghcr.io/example`; the workflows publish
`ghcr.io/example/illarin-api:<commit>` and
`ghcr.io/example/illarin-web:<commit>`.

Set `SITE_URL` to the site's address. Keep its `blog.` DNS name pointed at the
gateway so old post addresses redirect to `/blog`.

Generate `LINKING_HMAC_KEY` and `PUBLICATION_SECRET_KEY` as 32 random bytes each,
encoded as unpadded base64url. They are separate keys and never share a value.
Use a separate, randomly generated PostgreSQL password and update both
`POSTGRES_PASSWORD` and `DATABASE_URL` with the same value.

Set `UMAMI_DATABASE_PASSWORD` to a URL-safe random value, `UMAMI_APP_SECRET` to
a long random value, and `UMAMI_ADMIN_PASSWORD` to at least 8 characters. Each
deploy creates Umami's role and schema if they are missing, sets the `admin`
user's password from the env file, and creates the website the site's pages
report to.

The API accepts one mail transport. For SMTP, set `SMTP_ADDR` and `SMTP_FROM`,
and set `SMTP_USERNAME` and `SMTP_PASSWORD` when the relay needs a login. Leave
the Microsoft 365 values empty. For Microsoft Graph, leave the SMTP values empty
and install the Microsoft secret as shown above.

## Publish and deploy

GitHub Actions runs CI on every branch. A successful push to the repository's
default branch publishes immutable images. The manual production workflow only
deploys when it is run from that default branch.

Configure the `production` GitHub environment with:

| Name | Kind | Purpose |
| --- | --- | --- |
| `PRODUCTION_URL` | variable | Public site URL shown by GitHub |
| `PRODUCTION_HOST` | secret | Hostname or address used by SSH |
| `PRODUCTION_USER` | secret | Deployment user |
| `PRODUCTION_SSH_PORT` | secret | SSH port |
| `PRODUCTION_SSH_KEY` | secret | Private Ed25519 deployment key |
| `PRODUCTION_HOST_KEYS` | secret | Verified `known_hosts` entry |
| `PRODUCTION_ENV_FILE` | variable, optional | Existing production settings file; defaults to `/etc/illarin/production.env` |
| `PRODUCTION_ROOT` | variable, optional | Release directory; defaults to `/opt/illarin` |

The deployment workflow copies only the control files, selects images by the
full commit SHA, applies forward database migrations, waits for health checks,
and runs smoke checks. Application rollback returns to the previous images; it
does not reverse a database migration.

For a manual deployment from an installed release directory:

```bash
make prod-config-check ILLARIN_VERSION=<full-lowercase-commit-sha>
make prod-deploy VERSION=<full-lowercase-commit-sha>
make prod-smoke
```

The smoke check proves that `/blog` and its feed answer under the site, old blog
hostname paths redirect there, the `analytics.` hostname reaches Umami, and the
retention service is running.

Useful operating commands are listed by `make help`. In particular:

```bash
make prod-status
make prod-logs SERVICE=api
make prod-restart SERVICE=api
make prod-rollback
```

## Close the site for a while

`make prod-close` shows every visitor a closed page and prints a private link. Open the link to use the site as usual for a day. `make prod-open`
opens the site to everyone and ends the link.

The gateway tells visitors from its own checks by the `X-Forwarded-For` header, so the proxy in front has to send it. After closing, open the
site in a private window to see the closed page yourself.

## Update the apps in theme photos

Change the two image versions at the top of `photos/Dockerfile` and deploy. The
API sees the new version and photographs every theme for that app again, one at
a time. A theme keeps its old photos until the new ones are ready. The errors
page lists any theme that fails, and each is tried 3 times. `docker image prune`
removes the old image.

## Choose the owner

The owner is the one admin who makes and removes the others, on the staff
area's Team page. Only the command line sets who it is. Sign up on the site and
verify the email first, then run:

```bash
make prod-make-owner HANDLE=<your handle>
```

The same command on a development machine is `make make-owner HANDLE=<handle>`.
Running it for another account passes the site on to them, and the owner before
stays an admin. Staff pages open once the account has two-step sign-in.

## Backups and recovery

The backup job writes a PostgreSQL dump first, then uploads that dump and the
immutable blob directory to restic while blob deletion is locked. Uploaded post
media and avatars are blobs, so they travel with it. The image cache is
disposable and is not backed up, and the blog's social cards are composed on request
rather than stored, so a restore has nothing to rebuild. The timer runs it every
6 hours, and each snapshot is kept for `RESTIC_KEEP_DAYS`, 30 by default.

Configure `RESTIC_REPOSITORY`, the standard `AWS_*` credentials required by an
S3-compatible destination, and the `restic-password` secret. Then initialize,
check, and exercise the repository before enabling scheduled backups:

```bash
make prod-backup-init
make prod-backup
make prod-backup-check
```

Those commands require `BACKUPS_ENABLED=true`. Set it after installing the backup
credentials, then run them before enabling scheduled backups.

Some S3-compatible storage keeps every deleted file as a hidden version. On
Backblaze B2, set the bucket's lifecycle to "Keep only the last version of the
file", or old backups are never really gone and the bucket keeps growing.

Install the units from `ops/systemd` and create `/etc/illarin/backups-enabled`,
which all of them look for:

```bash
sudo cp ops/systemd/illarin-* /etc/systemd/system/
sudo touch /etc/illarin/backups-enabled
sudo systemctl daemon-reload
sudo systemctl enable --now illarin-backup.timer illarin-backup-check.timer \
  illarin-removals.timer
```

### What was erased stays erased

A backup still holds works and accounts that were erased after it was made. The
API lists each erased work and each closed, reopened or erased account, and
`illarin-removals.timer` copies that list to the same repository every 10
minutes when it changed. The list is a snapshot of its own, tagged `removals`,
and does not age out with the backups. `make prod-backup-removals` copies it at
once. Staff get an alert when a change is not copied within an hour.

### Restore a backup

A restore needs an empty database and a stopped site. Keep the same
`POSTGRES_USER`, because it owns the tables in the backup.

1. Install the release, its settings and the `restic-password` secret on the
   host. Leave the timers off. On a new host, make the directories the
   containers write to:

   ```bash
   sudo install -d -o 10001 -g 10001 /srv/illarin/uploads /srv/illarin/backup-work
   ```

2. If the old database still answers, run `make prod-backup-removals`.
3. Stop the site with `ILLARIN_VERSION=<sha> ops/compose.sh down`. Move the old
   `postgres` directory aside if there is one. Do not delete it until the
   restored site works.
4. Restore, with the release the site ran:

   ```bash
   make prod-restore ILLARIN_VERSION=<full-lowercase-commit-sha>
   ```

   It takes the newest backup. Set `SNAPSHOT` to a restic snapshot id for an
   older one.
5. Run `make prod-deploy VERSION=<the same commit>`, look at the site, then turn
   the timers back on. Leave them off in a rehearsal, or its older list replaces
   the real one.

The command restores the files and the database, applies newer migrations, then
applies the list and deletes the files of erased works again. It fails when a
file is missing. If it stops partway, erased works may be back, so start again
from step 3 and do not open the site.

If the old server died in the middle of a backup, its lock blocks the repository
for up to 30 minutes. The restore waits, and if it gives up, run it again.

Everything else that happened after the backup is lost, such as new works,
takedowns and suspensions. A work that its creator deleted after the backup is
public again. Staff have to repeat a takedown that is missing.

Rehearse this on another host or data directory, never over production data and
never for the first time during an outage. A healthy deployment without a tested
off-host restore is not recoverable.

## Alerts

An admin chooses the Discord channel and email address for alerts on the staff
pages, under "Team and alerts". Illarin posts there when an error repeats, a
backup fails or is late, the list of what was erased isn't copied, the disk is
nearly full, or account emails stop sending. What broke and why is on the errors
page for 30 days, and in the API container's log when the database is down.

Illarin can't report its own outage, so the `Site check` workflow does it from
GitHub every 10 minutes. It needs the repository variable `PRODUCTION_URL` and
the repository secret `ALERT_DISCORD_WEBHOOK`. It posts when the site goes down
and when it is back. GitHub pauses scheduled workflows in a public repository
after 60 days without activity.

Watch certificate expiry and Microsoft application-secret expiry yourself.
