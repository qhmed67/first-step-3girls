-- Third admin account, same allowlist mechanism.
insert into public.admin_emails (email) values ('itza7mqd@gmail.com')
on conflict (email) do nothing;
