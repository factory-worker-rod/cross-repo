# inventory-api

HTTP API for Acme item and stock data (Node 24, TypeScript run directly by
Node, no build step). Owned by the inventory team.

## Layout

- `src/server.ts`: routes (`node:http`). The route list in README.md is the
  public contract.
- `src/items.ts`: item and legacy stock reads (uses `toKg` and `StockStatus`
  from `@acme/units`; reads `items` and `stock_level()` from inventory-db).
- `src/reservations.ts`: calls the `reserve_stock` SQL function.
- `src/db.ts`: opens PGlite and applies migrations from the inventory-db repo
  checked out next to this one (`INVENTORY_DB_DIR`, default `../inventory-db`).
- `src/dev-seed.ts`: demo catalogue for local runs and client contract tests.
- `ops/access-sample.log`: 7-day access log sample from the edge proxy.
- `consumers.yaml`: known clients of the HTTP API.

## Commands

- `npm test`: unit and HTTP tests against real Postgres (PGlite).
- `npm start`: local server on `PORT` (default 8080) with demo data.

## Internal packages

`@acme/units` comes from the internal package feed, not the public npm
registry. In this workspace the feed is a directory of tarballs,
`$ACME_PACKAGES_DIR` (default: `../.packages` next to this repo). Install or
change the version with
`npm install --no-save "$ACME_PACKAGES_DIR/acme-units-<version>.tgz"` and keep
the range in `package.json` in sync. A plain `npm install` cannot resolve
`@acme/*` packages.

## Rules

- Removing or changing a route or response field is a breaking change for
  clients; check `consumers.yaml` and announce it.
