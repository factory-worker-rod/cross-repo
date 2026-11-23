-- Items and reservations.
create table items (
  sku          text primary key,
  name         text not null,
  weight_value numeric(10, 3) not null,
  weight_unit  text not null check (weight_unit in ('kg', 'g', 'lb', 'oz')),
  qty_on_hand  integer not null default 0 check (qty_on_hand >= 0),
  updated_at   timestamptz not null default now()
);

create table reservations (
  id         serial primary key,
  sku        text not null references items (sku),
  qty        integer not null check (qty > 0),
  created_at timestamptz not null default now()
);

create index reservations_sku_idx on reservations (sku);
