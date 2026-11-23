---
name: review-guidelines
description: Review rules for units-lib (@acme/units). Flags every change to the library's public API, labels it BREAKING or ADDITIVE, and lists the consumer repos from consumers.yaml.
---

# Review guidelines: units-lib

This repository publishes `@acme/units`. Other repositories depend on it, so
its exports are a contract. Apply these rules on every review, in addition to
the usual correctness checks.

## Flag every public API change

Anything exported from `src/index.ts` is public API. Report one finding for
each change to it, with one of these labels:

- **BREAKING** (high severity): incompatible for existing callers. Examples:
  removing or renaming an export; changing the parameters, parameter order,
  parameter types or return type of an exported function; changing what it
  throws, its units or its rounding; changing or removing a value of an
  exported constant (for example `StockStatus`).
- **ADDITIVE** (low severity): compatible for existing callers. Examples: a new
  export, a new optional parameter with a default, a new value that callers do
  not have to handle.

For every finding, BREAKING or ADDITIVE:

1. Read `consumers.yaml` at the repository root. List every known consumer
   repo that uses the changed symbol, with the `file:line` recorded there and
   the consumer's declared version range. For an ADDITIVE change to a new
   symbol, say that no consumer uses it yet.
2. Say that `consumers.yaml` is maintained by hand and may be incomplete, and
   ask for the cross-repo impact check to be run before merge.

For BREAKING findings, also check that `package.json` moves to a new major
version and that `CHANGELOG.md` has a migration note. Report each one that is
missing as its own finding. ADDITIVE changes need a minor version and a
changelog entry.

Internal refactors that leave every export's behavior identical are not API
changes.
