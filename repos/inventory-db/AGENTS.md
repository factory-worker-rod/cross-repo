# inventory-db

The Acme inventory database: schema, migrations and SQL functions
(Postgres, plpgsql). Owned by the inventory team. Other repos call the SQL
functions directly, so function signatures and table columns are contracts.

## Layout

- `migrations/NNN_*.sql`: applied in file-name order to an empty database.
- `src/apply.ts`: `apply(db)` runs every migration against anything with
  `exec(sql)`, for example a PGlite instance. Consumer repos import it from the
  sibling checkout (`INVENTORY_DB_DIR`, default `../inventory-db`) in their
  tests.
- `consumers.yaml`: known callers of each function and table.

## Commands

- `npm test`: applies the migrations to an in-process Postgres (PGlite) and
  tests the functions.

## Rules

- Never edit a migration that has shipped; add a new one.
- Changing a function signature (adding a required parameter, renaming,
  changing types) breaks every caller. Check `consumers.yaml` and the callers'
  tests first.
