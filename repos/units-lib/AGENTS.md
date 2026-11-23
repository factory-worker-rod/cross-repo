# units-lib

Shared TypeScript library published as `@acme/units` to the internal package
feed. Owned by the platform team. Used by several services and jobs, so treat
every export in `src/index.ts` as a public contract.

## Layout

- `src/index.ts`: the whole public API (`toKg`, `roundTo`, `formatWeight`,
  `isMassUnit`, `StockStatus`, `MassUnit`).
- `scripts/strip-types.mjs`: builds `dist/` with Node's type stripper on
  `npm pack` (Node does not strip types inside `node_modules`).
- `consumers.yaml`: known consumer repos and what they use.

## Commands

- `npm test`: unit tests (`node:test`, Node 24, no build step).
- `npm pack`: builds `dist/` and produces `acme-units-<version>.tgz` for the feed.

## Rules

- Semver. Removing or changing an export is a major version; record it in
  `CHANGELOG.md` with a migration note.
- Update `consumers.yaml` when you learn about a new consumer.
