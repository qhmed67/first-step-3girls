-- orders.public_token was generated on insert but never read anywhere.
-- Stop storing it (the create-order function no longer writes it); the
-- column drops in a later migration once the function deploy is live, so
-- the deploy order between function and migration cannot break inserts.
alter table public.orders alter column public_token drop not null;
