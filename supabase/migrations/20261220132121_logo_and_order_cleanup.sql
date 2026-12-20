-- Editable brand logo and an admin-only way to clear the orders list.
alter table public.product_config
  add column if not exists logo_url text not null default '';

-- Deleting an order cascades to its order_events rows.
create policy orders_admin_delete on public.orders
  for delete to authenticated using (public.is_admin());

grant delete on public.orders to authenticated;
