-- Lets a signed-in person claim an organizer invitation for their own email.
-- Covers people who already had an account before they were invited (the
-- auth.users trigger only runs on sign-up).
create or replace function public.claim_invite()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
begin
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is null then return false; end if;
  insert into public.organizers (user_id, email, role)
  select auth.uid(), v_email, i.role from public.organizer_invites i where i.email = v_email
  on conflict (user_id) do nothing;
  return exists (select 1 from public.organizers where user_id = auth.uid());
end;
$$;

revoke all on function public.claim_invite() from public, anon;
grant execute on function public.claim_invite() to authenticated;
