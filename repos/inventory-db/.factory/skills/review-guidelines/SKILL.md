---
name: review-guidelines
description: Review rules for inventory-db. Flags every change to a SQL function signature or to the schema, labels it BREAKING or ADDITIVE, and lists the callers from consumers.yaml.
---

# Review guidelines: inventory-db

Other repositories call this database's SQL functions and read its tables
directly, so function signatures and the schema are a contract. Apply these
rules on every review, in addition to the usual correctness checks.

## Flag every function or schema change

Report one finding for each migration that changes a function or the schema,
with one of these labels:

- **BREAKING** (high severity): incompatible for existing callers. Examples:
  dropping or renaming a function; adding a required parameter, removing a
  parameter, or changing parameter or return types or returned columns;
  dropping or renaming a table or column; changing a column type; adding a NOT
  NULL column without a default; changing what a function raises or returns
  for existing inputs.
- **ADDITIVE** (low severity): compatible for existing callers. Examples: a new
  function, a new nullable column or a column with a default, a new index, a
  new optional parameter with a default.

For every finding, BREAKING or ADDITIVE:

1. Read `consumers.yaml` at the repository root and list every known caller of
   the changed object, with the `file:line` recorded there. For a new object,
   say that no caller uses it yet.
2. Say that `consumers.yaml` is maintained by hand and may be incomplete, and
   ask for the cross-repo impact check to be run against the callers' tests
   before merge.
3. Check that the change is a new migration file, not an edit to a shipped one.
