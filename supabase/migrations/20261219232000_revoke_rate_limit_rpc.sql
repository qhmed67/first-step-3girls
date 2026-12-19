-- Supabase grants execute to anon/authenticated by default, so revoking from
-- PUBLIC was not enough: any visitor could call bump_rate_limit and inflate
-- counters or grow rate_limits. Only the Edge Functions (service role) need it.
revoke execute on function public.bump_rate_limit(text, timestamptz) from anon, authenticated;
