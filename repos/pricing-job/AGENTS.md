# pricing-job

Nightly batch job that renders the customer price list (CSV) from the
catalogue export. Owned by the pricing team. Weights arrive in kg already;
the job only formats them with `formatWeight` from `@acme/units`.

## Layout

- `src/price-list.ts`: `buildPriceList`, `toCsv`.
- `src/main.ts`: reads `data/catalog.json`, prints CSV.

## Commands

- `npm test`
- `npm start`

## Internal packages

`@acme/units` comes from the internal package feed, not the public npm
registry. In this workspace the feed is a directory of tarballs,
`$ACME_PACKAGES_DIR` (default: `../.packages` next to this repo). Install or
change the version with
`npm install --no-save "$ACME_PACKAGES_DIR/acme-units-<version>.tgz"` and keep
the range in `package.json` in sync. A plain `npm install` cannot resolve
`@acme/*` packages.
