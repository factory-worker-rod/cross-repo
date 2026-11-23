# reports-scraper

Finance-ops reporting job. The daily run pulls available stock per SKU from
inventory-api and writes a CSV with weights; a quarter-end run pulls a
snapshot per item. Owned by finance ops. Low change rate; dependencies are
updated rarely.

## Layout

- `src/client.ts`: daily stock fetch.
- `src/quarterly.ts`: quarter-end snapshot fetch.
- `src/endpoints.ts`: base URL (`INVENTORY_API_URL`) and paths.
- `src/report.ts`: CSV rendering (`formatWeight`, `roundTo` from `@acme/units`).
- `config/`: SKU list and unit weights.
- `test/contract.test.ts`: runs the real inventory-api from the sibling
  checkout (`INVENTORY_API_DIR`, default `../inventory-api`).

## Commands

- `npm test`
- `npm start` (daily) or `npm start -- --quarter-end`

## Internal packages

`@acme/units` comes from the internal package feed, not the public npm
registry. In this workspace the feed is a directory of tarballs,
`$ACME_PACKAGES_DIR` (default: `../.packages` next to this repo). Install or
change the version with
`npm install --no-save "$ACME_PACKAGES_DIR/acme-units-<version>.tgz"` and keep
the range in `package.json` in sync. A plain `npm install` cannot resolve
`@acme/*` packages.
