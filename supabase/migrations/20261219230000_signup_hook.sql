-- Keep signups enabled but reject every new auth user whose email is not in
-- the admin allowlist. Adding an admin becomes one row in admin_emails; junk
-- accounts can never be created. The hook is enabled in the dashboard
-- (Authentication -> Hooks -> Before User Created -> public.before_user_created).
create or replace function public.before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if email <> '' and exists (select 1 from public.admin_emails e where e.email = email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object(
    'error', jsonb_build_object('http_code', 403, 'message', 'هذا الإيميل غير مسموح له بإنشاء حساب')
  );
end;
$$;

revoke all on function public.before_user_created(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created(jsonb) to supabase_auth_admin;

-- Admins manage the allowlist from the dashboard. is_admin() is security
-- definer, so this policy cannot recurse into admin_emails RLS.
create policy admin_emails_admin_write on public.admin_emails
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant insert, delete on public.admin_emails to authenticated;
