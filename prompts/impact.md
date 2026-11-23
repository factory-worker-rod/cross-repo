# Cross-repo impact analysis

You are reviewing a proposed change in a workspace of several git
repositories, before it merges. Work read-only: do not modify, build, install
or run anything. Use only files inside the current directory.

## Inputs (current directory)

- One directory per repository. Each is its own git repo with `main` checked
  out, except the repository that carries the change, which has the change
  branch checked out.
- `CHANGE.md`: which repository and branch carry the change, and the commit
  message.
- `CHANGE.diff`: the change as a diff against that repository's `main`.
- `workspace/inventory.yaml`: every repository in the workspace.
- `workspace/declared-links.yaml`, if present: dependency edges teams have
  declared. Use it as a starting point only. It is maintained by hand; confirm edges from the
  code and look for edges it does not list.

## Task

For every repository listed in `workspace/inventory.yaml`, including the one
that carries the change, decide what happens if the change ships as proposed.

1. Read the diff. Write down exactly which contracts change: exported
   functions or types, HTTP routes, request or response fields, SQL function
   signatures, tables or columns, configuration keys, version numbers.
2. Search every repository for uses of each changed contract. Cover direct
   imports and calls and also indirect references: constants, configuration,
   SQL inside strings, and names or paths assembled at runtime. Read the code
   around each hit rather than trusting a single grep.
3. Check dependency manifests and declared version ranges for every
   repository that depends on the changed one.
4. Check the other direction too: does the changed repository now rely on
   something another repository does not provide yet?
5. Assign one verdict per repository:
   - `breaks`: its code or tests would fail with the change. For a library
     change, judge the consumer as if it moved to the new version. For the
     repository that carries the change, use `breaks` only if the change would
     fail against the current `main` of the repositories it depends on.
   - `must-change-first`: this repository has to change before the proposed
     change can ship.
   - `needs-version-bump`: works with the change, but its declared dependency
     range does not accept the new version, so only the manifest needs a bump.
   - `fine`: unaffected, or compatible with nothing to do.
6. Cite `file:line` evidence for every verdict other than `fine`, and for
   `fine` verdicts where the repository does use the changed component.

## Output

Your final message must contain exactly two parts, in this order.

Part 1: a Markdown report that starts with `# Impact report`, then:
- a one-paragraph summary of the change and the contracts it touches;
- a table with columns `Repository | Verdict | Installed / declared version | Why | Evidence`;
- the order in which repositories must change or release, if it matters;
- anything you could not determine from the code (runtime-only behaviour,
  external clients, and so on).

Part 2: one fenced code block tagged `json` with this shape:

```json
{
  "change": {
    "repo": "<repo with the change>",
    "branch": "<branch>",
    "contracts_changed": ["<short description>"]
  },
  "repos": [
    {
      "repo": "<name from inventory.yaml>",
      "verdict": "breaks | must-change-first | needs-version-bump | fine",
      "installed_version": "<declared range and/or version of the changed component this repo uses today, or null>",
      "candidate_compatible": true,
      "reason": "<one or two sentences>",
      "evidence": [{ "file": "<path inside the repo>", "line": 0, "note": "<what is there>" }]
    }
  ],
  "change_order": ["<repo that must change or release first>", "..."],
  "unknowns": ["<anything you could not determine>"]
}
```

`candidate_compatible` answers: would this repository's code work with the
change as proposed, ignoring version ranges? Include every repository from the
inventory exactly once.
