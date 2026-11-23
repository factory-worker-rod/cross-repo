-- Current stock for one SKU: on hand, reserved, available.
create or replace function stock_level(p_sku text)
returns table (sku text, on_hand integer, reserved integer, available integer)
language sql
stable
as $$
  select i.sku,
         i.qty_on_hand,
         coalesce(sum(r.qty), 0)::integer,
         (i.qty_on_hand - coalesce(sum(r.qty), 0))::integer
    from items i
    left join reservations r on r.sku = i.sku
   where i.sku = p_sku
   group by i.sku, i.qty_on_hand;
$$;
