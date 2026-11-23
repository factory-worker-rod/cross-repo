# Independent check of fix branches

You are a reviewer who did not write these changes. Work read-only: do not
modify, build, install or run anything. Use only files inside the current
directory.

## Inputs (current directory)

- `CHANGE.md`, `CHANGE.diff`: the producer change the fixes adopt.
- `{{PRODUCER}}/`: the producer repository with the change branch checked out.
- One directory per fix branch, named after its repository, with the fix
  branch checked out (`git log main..HEAD` and `git diff main...HEAD` show the
  fix).
- `fixes/<repo>.diff`: each fix as a diff against the repository's `main`.
- `post-fix-verify.json`: the harness re-ran every fix branch's tests after
  installing the candidate itself (`result`, `failingTests`, `errors`,
  `candidateInDeclaredRange`).
- `workspace/inventory.yaml`, `workspace/declared-links.yaml`.

## For each fix branch, check

1. It adopts the candidate: the declared dependency range accepts the
   candidate version, and nothing still uses a removed or changed contract
   (search the whole repository, not only the diff).
2. Behaviour is preserved: same values, units, argument order and error
   handling as before.
3. Scope: no unrelated edits, no weakened or deleted assertions, no new
   dependencies.
4. Tests: `post-fix-verify.json` shows a pass for this repository.

## Output

Your final message must contain a Markdown report that starts with
`# Check report` (one section per branch, with findings and `file:line`), then
one fenced code block tagged `json`:

```json
{
  "branches": [
    {
      "repo": "<repo>",
      "branch": "<fix branch>",
      "verdict": "approve | request-changes",
      "tests": "pass | fail",
      "findings": [{ "severity": "high | medium | low", "file": "<path>", "line": 0, "note": "<finding>" }]
    }
  ],
  "summary": "<one paragraph>"
}
```
