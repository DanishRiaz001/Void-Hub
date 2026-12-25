-- Rule 2: a signed-in person can turn sending off or to test. Live comes only from go_live, which the server calls.
create function guard_workspace_settings() returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null and current_user not in ('authenticated', 'anon') then return new; end if;
  if new.send_mode = 'live' and old.send_mode <> 'live' then
    raise exception 'going live needs the typed word in Settings' using errcode = '42501';
  end if;
  if (new.sender_name is distinct from old.sender_name and (btrim(new.sender_name) = '' or new.sender_name ~ '[][{}<>[:cntrl:]]'))
     or (new.postal_address is distinct from old.postal_address
         and (btrim(new.postal_address, E' \n\r\t') = '' or new.postal_address ~ '[][{}<>]')) then
    raise exception 'write the real sender name and address' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger guard_workspace_settings before update on public.workspaces
  for each row execute function guard_workspace_settings();

-- Returns 'live', or the reason for refusing.
create function go_live(p_workspace uuid, p_user uuid, p_word text) returns text
language plpgsql security invoker set search_path = '' as $$
declare w public.workspaces;
begin
  if p_word is distinct from 'LIVE' then return 'wrong_word'; end if;
  if not exists (select 1 from public.members where workspace_id = p_workspace and user_id = p_user) then
    return 'not_a_member';
  end if;
  select * into w from public.workspaces where id = p_workspace for update;
  if w.is_test then return 'test_workspace'; end if;
  if coalesce(btrim(w.sender_name), '') = '' or coalesce(btrim(w.postal_address), '') = ''
     or w.sender_name ~ '[][{}<>]' or w.postal_address ~ '[][{}<>]' then
    return 'no_sender';
  end if;
  update public.workspaces set send_mode = 'live' where id = p_workspace;
  return 'live';
end $$;

-- Every number on the Today screen, counted in one moment. Row security still applies.
create function today_numbers(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with day as (
    select date_trunc('day', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi' as start
  ),
  open_replies as (
    select coalesce(label, 'unsorted') as label from public.replies
    where workspace_id = p_workspace and handled_at is null and label is distinct from 'auto_reply' and label is distinct from 'stop'
  ),
  open_quotes as (
    select o.quantity, p.name, o.created_at from public.orders o
    left join public.products p on p.id = o.product_id and p.workspace_id = o.workspace_id
    where o.workspace_id = p_workspace and o.stage = 'quote' and o.quote_approved_at is null
  ),
  done as (
    select 'leads' as kind, count(*) as total, max(created_at) as last_at from public.companies, day
      where workspace_id = p_workspace and not is_finding and created_at >= day.start
    union all
    select 'messages', count(*), max(created_at) from public.messages, day
      where workspace_id = p_workspace and created_at >= day.start
    union all
    select 'sent', count(*), max(sent_at) from public.messages, day
      where workspace_id = p_workspace and status = 'sent' and sent_at >= day.start
    union all
    select 'replies', count(*), max(received_at) from public.replies, day
      where workspace_id = p_workspace and received_at >= day.start
    union all
    select 'quotes', count(*), max(quote_approved_at) from public.orders, day
      where workspace_id = p_workspace and quote_approved_at >= day.start
  )
  select jsonb_build_object(
    'replies', (select count(*) from open_replies),
    'reply_labels', (select coalesce(jsonb_object_agg(label, total), '{}') from (select label, count(*) as total from open_replies group by label) l),
    'drafts', (select count(*) from public.messages where workspace_id = p_workspace and status = 'draft'),
    'quotes', (select count(*) from open_quotes),
    'quote_items', (select coalesce(jsonb_agg(jsonb_build_object('quantity', quantity, 'product', name) order by created_at), '[]')
                    from (select * from open_quotes order by created_at limit 2) q),
    'stages', (select coalesce(jsonb_object_agg(status, total), '{}')
               from (select status, count(*) as total from public.companies where workspace_id = p_workspace and not is_finding group by status) s),
    'done', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'total', total, 'last_at', last_at) order by last_at, kind), '[]')
             from done where total > 0),
    'unknown_sends', (select count(*) from public.messages where workspace_id = p_workspace and status = 'needs_check'),
    'failed_sends', (select count(*) from public.messages where workspace_id = p_workspace and status = 'failed'),
    'failed_jobs', (select coalesce(jsonb_object_agg(type, total), '{}')
                    from (select type, count(*) as total from public.jobs where workspace_id = p_workspace and status = 'failed' group by type) j)
  )
$$;

revoke all on function guard_workspace_settings(), go_live(uuid, uuid, text), today_numbers(uuid)
  from public, anon, authenticated, service_role;
grant execute on function go_live(uuid, uuid, text) to service_role;
grant execute on function today_numbers(uuid) to authenticated;
