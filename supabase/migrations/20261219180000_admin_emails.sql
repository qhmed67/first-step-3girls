-- Admin access by verified email (Google sign-in), alongside the existing
-- user_id allowlist. Adding an email here is enough to let that account in;
-- removing it revokes access on the next request.
create table if not exists public.admin_emails (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  created_at timestamptz not null default now()
);

insert into public.admin_emails (email) values ('monaelgamasy82@gmail.com')
on conflict (email) do nothing;

alter table public.admin_emails enable row level security;

-- A signed-in user may only read the row matching their own verified email.
create policy admin_emails_self_read on public.admin_emails
  for select to authenticated
  using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

grant select on public.admin_emails to authenticated;

-- Same definition plus the email allowlist. Security definer with an empty
-- search_path, and it runs as the table owner so RLS cannot recurse here.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (
        select 1 from public.admin_emails e
        where e.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
$$;
