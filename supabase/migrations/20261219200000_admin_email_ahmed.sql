-- Second admin account, same allowlist mechanism.
insert into public.admin_emails (email) values ('ahmedalmslm74@gmail.com')
on conflict (email) do nothing;
