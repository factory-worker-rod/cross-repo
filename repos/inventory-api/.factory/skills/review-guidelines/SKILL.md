---
name: review-guidelines
description: Review rules for inventory-api. Flags every change to the HTTP contract or to the database objects it uses, labels it BREAKING or ADDITIVE, and lists the clients from consumers.yaml.
---

# Review guidelines: inventory-api

This repository serves the `/v1/items` HTTP API. Its routes and response
shapes are a contract with clients. Apply these rules on every review, in
addition to the usual correctness checks.

## Flag every HTTP contract change

The routes in `src/server.ts` and the response shapes in README.md are the
contract. Report one finding for each change to them, with one of these
labels:

- **BREAKING** (high severity): incompatible for existing clients. Examples:
  removing a route or changing its method or path; removing or renaming a
  response field or changing its type or meaning; changing a status code
  clients rely on; adding a required request field.
- **ADDITIVE** (low severity): compatible for existing clients. Examples: a new
  route, a new response field, a new optional request field.

For every finding, BREAKING or ADDITIVE:

1. Read `consumers.yaml` at the repository root and list every known client
   that uses the route, as recorded there.
2. Say plainly that `consumers.yaml` and the access log sample only show known
   or recent clients. Zero traffic in `ops/access-sample.log` is not proof that
   nobody calls the route. Ask for the cross-repo impact check before merge.
3. Check that `CHANGELOG.md` records the change and that the version is bumped
   (major for BREAKING, minor for ADDITIVE).

## Database dependencies

Flag as **BREAKING (dependency)** any new read or write of a table column or SQL
function that the inventory-db repo does not provide yet. Name inventory-db as
the repo that has to change first.

Internal refactors that leave every response identical are not contract
changes.
