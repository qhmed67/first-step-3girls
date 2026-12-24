-- The email branch of is_admin() trusted the JWT email claim alone. A
-- password signup for an allowlisted-but-unregistered email could claim
-- admin before the real owner ever signs in. Require a confirmed address
-- whose auth.users row matches both the uid and the allowlist email, the
-- same check the dashboard client already makes.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
      or exists (
        select 1
        from public.admin_emails e
        join auth.users u on u.id = auth.uid()
        where e.email = lower(coalesce(auth.jwt() ->> 'email', ''))
          and e.email = lower(coalesce(u.email, ''))
          and u.email_confirmed_at is not null
      )
$$;
