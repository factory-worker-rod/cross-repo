-- Reserve stock for a SKU. Returns the reservation id.
-- Raises when the SKU is unknown or not enough stock is available.
create or replace function reserve_stock(p_sku text, p_qty integer)
returns integer
language plpgsql
as $$
declare
  v_available integer;
  v_id integer;
begin
  select s.available into v_available from stock_level(p_sku) s;
  if v_available is null then
    raise exception 'unknown sku %', p_sku;
  end if;
  if v_available < p_qty then
    raise exception 'insufficient stock for %: requested %, available %', p_sku, p_qty, v_available;
  end if;
  insert into reservations (sku, qty) values (p_sku, p_qty) returning id into v_id;
  return v_id;
end;
$$;
