# @acme/units

Weight helpers shared across Acme inventory services.

```ts
import { toKg, formatWeight } from '@acme/units';

formatWeight(toKg(1.5, 'lb')); // "0.68 kg"
```

Run `npm test`. Publish with `npm pack` (the internal feed takes tarballs).
