# orders-worker

Reserves stock and computes shipping weight for each order message.

```sh
echo '{"id":"ORD-1","lines":[{"sku":"BOLT-M8","qty":2,"weight":12,"unit":"g"}]}' | npm start
```

`npm test` runs against PGlite with migrations from `../inventory-db`.
