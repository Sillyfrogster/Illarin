# Written pages

Each file here is a public page at `/docs/<file name>`, and each file in `../legal` is one at `/legal/<file name>`. Their titles and order are in `src/lib/written-pages.ts`. A file starts with its first paragraph, because the page shows the title. Headings are public links, so keep them stable.

`api/internal/connect/documentation_test.go` runs the request examples in `app-integration.md` against the API. Run it with `make test TEST=./internal/connect/...`.
