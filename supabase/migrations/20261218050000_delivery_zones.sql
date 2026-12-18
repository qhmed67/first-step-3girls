-- Zone-based delivery like the reference store: grouped governorates share
-- a price, unlisted governorates fall back to default_shipping, and
-- 'on_contact' mode leaves the fee for the seller to confirm by phone.
alter table public.product_config
  add column if not exists delivery_mode text not null default 'zones'
    check (delivery_mode in ('zones', 'on_contact')),
  add column if not exists delivery_zones jsonb not null
    default '[{"label":"القاهرة والجيزة","price":70,"governorates":["القاهرة","الجيزة"]}]'::jsonb,
  add column if not exists default_shipping int not null default 70
    check (default_shipping >= 0);

-- On-contact orders carry no fee yet: shipping stays null until confirmed.
alter table public.orders
  alter column shipping drop not null;
