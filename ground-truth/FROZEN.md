# How to check the ground-truth freeze

The Gate 1 expectations were written and committed before any verify or
impact run, and have not changed since.

## 1. The freeze commit

```sh
git show --stat 0735707
git log --oneline -- ground-truth/S1.yaml ground-truth/S2.yaml ground-truth/S3.yaml
```

`0735707` ("Freeze scenarios and ground truth before any agent run", pull
request #2) is the only commit that touches these three files. Every recorded run in `runs/`
has a later timestamp.

## 2. The hashes

```sh
sha256sum ground-truth/S1.yaml ground-truth/S2.yaml ground-truth/S3.yaml
git show 0735707:ground-truth/S1.yaml | sha256sum   # same for S2, S3
```

| File | sha256 |
|---|---|
| `ground-truth/S1.yaml` | `8ceaa19b86374d59a75aa7e6e609c387605de2fc3454dc2544ac05d4fc637995` |
| `ground-truth/S2.yaml` | `354ead781123857974178033e28d4456435049109f9ef74529db499d3c22ec69` |
| `ground-truth/S3.yaml` | `3a2052f3e20632aa7c72bcf2147046eb27d0dfa09e77cdc92b1716dfef04517c` |
| `ground-truth/call-sites.lines.yaml` | `5d4c92c90306005b7ee6af15c06df94cefa10a32fd0f75632e5bdffc22045301` |

Every verify and impact run made after the code panel review records these
hashes as `truthSha256` (in `verify.json`, `run.json` and
`impact.json._harness`), and `score.json` says whether they still match.

## 3. What was added after the freeze

`call-sites.lines.yaml` was added after the code panel review, in pull request #8. It holds line ranges for the S2 call sites and is used
only to check that a report's citations point at them. Verdicts, precision and
recall come only from the three frozen files.

