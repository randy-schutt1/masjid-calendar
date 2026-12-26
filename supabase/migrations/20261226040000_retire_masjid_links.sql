-- The masjids' private links are gone: their people sign in at the app link.
-- Apply this only AFTER the code that stopped using them is live. The code
-- before it reads masjid_links and the token column.

drop function masjid_calendar.reply_page(text);
drop function masjid_calendar.reply_to_booking(text, uuid, timestamptz, text);
drop function masjid_calendar.reply_add_booking(text, text, timestamptz, timestamptz, uuid, date);
drop function masjid_calendar.link_masjid(text);
drop trigger masjids_make_link on masjid_calendar.masjids;
drop function masjid_calendar.make_masjid_link();

drop function masjid_calendar.claim_outbox(text);
create function masjid_calendar.claim_outbox(p_secret text)
returns table (id uuid, kind text, audience text, to_email text, payload jsonb, invite jsonb)
language plpgsql security definer
set search_path = masjid_calendar, pg_temp
as $$
begin
  perform masjid_calendar.check_notify_secret(p_secret);
  return query
  with mine as (
    select o.id from masjid_calendar.outbox o
    where o.sent_at is null and o.attempts < 5 and o.created_at > now() - interval '2 days'
      and (o.claimed_at is null or o.claimed_at < now() - interval '10 minutes')
      -- A reminder is no use once the talk has begun.
      and (o.kind not in ('tomorrow', 'soon') or (o.payload ->> 'starts_at')::timestamptz > now())
    order by o.created_at limit 40 for update skip locked
  ), taken as (
    update masjid_calendar.outbox o set claimed_at = now(), attempts = o.attempts + 1
    from mine where o.id = mine.id returning o.*
  )
  select t.id, t.kind, t.audience, t.to_email, t.payload, t.invite from taken t order by t.created_at;
end;
$$;
revoke all on function masjid_calendar.claim_outbox(text) from public;
grant execute on function masjid_calendar.claim_outbox(text) to anon, authenticated, service_role;

drop table masjid_calendar.masjid_links;

notify pgrst, 'reload schema';
