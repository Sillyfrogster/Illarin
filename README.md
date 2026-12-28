# Illarin

Illarin is a site where people share what they make for AI roleplay: characters, lorebooks, presets, themes, packs and
extensions. It runs at [illarin.com](https://illarin.com).

Every work gets a page of its own that shows what's inside. Visitors can download it in the file types its kind supports, or send
it straight to an app they linked, such as SillyTavern or Lumiverse. Creators edit their works on the site, and every download is
written from the latest published version.

## Run it

You need Go, Bun, Docker, nginx, and Postgres on `localhost:5432` with an empty database named `illarin_dev`.

```bash
make setup   # get a fresh clone ready
make api     # the API
make web     # the site
make proxy   # everything together at http://localhost:8000
make photos  # photos of published themes, optional
```

Run each of the last four in its own terminal. `make check` runs everything CI runs, and `make help` lists the rest.

- `api/` is the API, in Go over Postgres.
- `web/` is the site, in Next.js.
- `photos/` is the container that photographs themes in their apps.
- `ops/` explains how to [host it yourself](ops/README.md).

## Link your app

Any app can link to Illarin. The [guide for apps](https://illarin.com/docs/app-integration) has the details. Extension makers can
[publish from GitHub](https://illarin.com/docs/extension-publishing).

## Take part

Anyone can [open an issue](https://github.com/Sillyfrogster/Illarin/issues). [Contributing](CONTRIBUTING.md) says how the project
takes changes, and [Security](SECURITY.md) says how to report a security problem.

Illarin is under the [Apache License 2.0](LICENSE).
