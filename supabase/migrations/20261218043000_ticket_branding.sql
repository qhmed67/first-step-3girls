-- Ticket branding and payment settings for the single-product store.
-- Additive only: the current product_config row keeps its live copy until
-- the admin rewrites it from the dashboard.

alter table public.product_config
  add column if not exists payment_accounts jsonb not null default '[]'::jsonb,
  add column if not exists whatsapp_number text not null default '';
