-- Let open customer pages learn about admin saves instantly: publish the
-- config row for Realtime with the full old row available to the trigger.
alter table public.product_config replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.product_config;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
