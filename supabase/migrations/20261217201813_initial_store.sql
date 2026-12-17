-- Monly single-product store: admin allowlist, product config, guest orders,
-- telegram staff, rate limits, and a capped public image bucket.

create extension if not exists pgcrypto;

-- Admin allowlist. Signups stay disabled in the dashboard; the owner inserts
-- his own auth user id here. No default accounts, no seeded passwords.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;

-- Device id sent by the storefront in the x-client-id header (guest orders).
create or replace function public.current_client_id()
returns text
language sql stable
as $$
  select nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-id'
$$;

-- Single editable product (id = 1). Every storefront block comes from here.
create table public.product_config (
  id int primary key check (id = 1),
  brand text not null default 'Monly',
  tagline text,
  kicker text,
  product_name text not null,
  bio text,
  price int not null check (price >= 0),
  old_price int check (old_price is null or old_price >= 0),
  currency text not null default 'ج.م',
  images text[] not null default '{}' check (cardinality(images) <= 3),
  offers jsonb not null default '[]'::jsonb,
  contents_title text,
  contents jsonb not null default '[]'::jsonb,
  facts_title text,
  facts jsonb not null default '[]'::jsonb,
  footer_note text,
  updated_at timestamptz not null default now()
);

insert into public.product_config (
  id, brand, tagline, kicker, product_name, bio, price, old_price, currency,
  images, offers, contents_title, contents, facts_title, facts, footer_note
) values (
  1,
  'Monly',
  'عسل بلدي طبيعي · الدفع عند الاستلام',
  'عرض كومبو العسل',
  'عرض كومبو البركة والتوفير من وزارة الزراعة',
  '٢ كيلو عسل سدر جبلي، ٢ كيلو عسل حبة البركة، ١ كيلو عسل موالح، ١ كيلو عسل برسيم، مع كيس طلع نخيل وكيس حبوب لقاح.',
  650, 1000, 'ج.م',
  '{}'::text[],
  '[{"id":"combo-1","label":"عرض التوفير المميز — كومبو واحد","details":"٦ كيلو عسل + كيس طلع نخيل + كيس حبوب لقاح","qty":1,"price":650,"shipping":70},{"id":"combo-2","label":"عرض التوفير الأكبر — عرضين","details":"١٢ كيلو عسل + ٢ كيس طلع نخيل + ٢ كيس حبوب لقاح","qty":2,"price":1300,"shipping":0}]'::jsonb,
  'العرض مكون من:',
  '["٢ كيلو عسل سدر جبلي","٢ كيلو عسل حبة البركة","١ كيلو عسل موالح","١ كيلو عسل برسيم","كيس طلع نخيل","كيس حبوب لقاح"]'::jsonb,
  'الشحن والدفع',
  '[{"label":"الشحن للعرض الواحد","value":"٧٠ جنيه"},{"label":"عرضان معًا","value":"شحن مجاني لجميع المحافظات"},{"label":"التوصيل","value":"خلال ٣ إلى ٥ أيام"},{"label":"الدفع","value":"عند الاستلام"}]'::jsonb,
  'عسل بلدي طبيعي · الدفع عند الاستلام'
) on conflict (id) do nothing;

-- Guest COD orders. Inserts happen only in the create-order Edge Function
-- (service role) after Turnstile verification and the 30-second rate limit.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  public_token text not null unique,
  idempotency_key uuid not null unique,
  client_id uuid,
  customer_name text not null,
  phone text not null,
  governorate text not null,
  address text not null,
  offer_id text not null,
  offer_label text not null,
  qty int not null default 1 check (qty between 1 and 10),
  unit_price int not null check (unit_price >= 0),
  subtotal int not null check (subtotal >= 0),
  shipping int not null check (shipping >= 0),
  total int not null check (total >= 0),
  currency text not null default 'ج.م',
  product_name_snapshot text not null,
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  ip_hash text,
  phone_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index orders_client_created_idx on public.orders (client_id, created_at desc);
create index orders_ip_created_idx on public.orders (ip_hash, created_at desc);
create index orders_phone_created_idx on public.orders (phone_hash, created_at desc);
create index orders_created_idx on public.orders (created_at desc);

-- Append-only audit trail for status changes. Internal notes stay here.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  actor text not null,
  from_status text,
  to_status text,
  note text,
  at timestamptz not null default now()
);

create table public.telegram_staff (
  telegram_user_id bigint primary key,
  name text,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (key, window_start)
);

create or replace function public.bump_rate_limit(p_key text, p_window_start timestamptz)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  current_count int;
begin
  insert into public.rate_limits (key, window_start, count)
  values (p_key, p_window_start, 1)
  on conflict (key, window_start)
    do update set count = public.rate_limits.count + 1
  returning count into current_count;
  return current_count;
end;
$$;

revoke all on function public.bump_rate_limit(text, timestamptz) from public;
grant execute on function public.bump_rate_limit(text, timestamptz) to service_role;

-- RLS: deny by default everywhere. No anon write policy exists on orders.
alter table public.admins enable row level security;
alter table public.product_config enable row level security;
alter table public.orders enable row level security;
alter table public.order_events enable row level security;
alter table public.telegram_staff enable row level security;
alter table public.rate_limits enable row level security;

create policy product_config_public_read on public.product_config
  for select to anon, authenticated using (true);
create policy product_config_admin_update on public.product_config
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy orders_own_read on public.orders
  for select to anon, authenticated
  using (client_id is not null and client_id::text = public.current_client_id());
create policy orders_admin_read on public.orders
  for select to authenticated using (public.is_admin());
create policy orders_admin_update on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy order_events_admin_read on public.order_events
  for select to authenticated using (public.is_admin());
create policy order_events_admin_insert on public.order_events
  for insert to authenticated with check (public.is_admin());

create policy telegram_staff_admin_read on public.telegram_staff
  for select to authenticated using (public.is_admin());
create policy telegram_staff_admin_write on public.telegram_staff
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy admins_self_read on public.admins
  for select to authenticated using (user_id = auth.uid());

-- rate_limits: service-role only, intentionally no policies.

grant select on public.product_config to anon, authenticated;
grant update on public.product_config to authenticated;
grant select on public.orders to anon, authenticated;
grant update on public.orders to authenticated;
grant select, insert on public.order_events to authenticated;
grant usage on sequence public.order_events_id_seq to authenticated;
grant select, insert, update, delete on public.telegram_staff to authenticated;
grant select on public.admins to authenticated;
revoke all on public.rate_limits from anon, authenticated;

-- Product photos: public read, admin-only writes, hard caps server-side.
-- At most 3 files are referenced by config; each file is capped at 20 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images', 'product-images', true, 20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy product_images_public_read on storage.objects
  for select to anon, authenticated using (bucket_id = 'product-images');
create policy product_images_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'product-images' and public.is_admin());
create policy product_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());
create policy product_images_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'product-images' and public.is_admin());
