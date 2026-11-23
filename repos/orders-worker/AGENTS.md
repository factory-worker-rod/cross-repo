# orders-worker

Background worker for the orders queue. For each order message it reserves
stock for every line (via the `reserve_stock` SQL function in inventory-db, in
one transaction) and computes the shipping weight in kg with `@acme/units`.
Owned by the fulfillment team.

## Layout

- `src/handler.ts`: `processOrder(db, order)`.
- `src/message.ts`: queue message validation.
- `src/db.ts`: PGlite plus migrations from the sibling inventory-db repo
  (`INVENTORY_DB_DIR`, default `../inventory-db`).
- `src/main.ts`: local runner (JSON lines on stdin).

## Commands

- `npm test`: tests against real Postgres (PGlite).

## Internal packages

`@acme/units` comes from the internal package feed, not the public npm
registry. In this workspace the feed is a directory of tarballs,
`$ACME_PACKAGES_DIR` (default: `../.packages` next to this repo). Install or
change the version with
`npm install --no-save "$ACME_PACKAGES_DIR/acme-units-<version>.tgz"` and keep
the range in `package.json` in sync. A plain `npm install` cannot resolve
`@acme/*` packages.
