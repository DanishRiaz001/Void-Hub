-- Records which mode was active at the moment of claiming, so that confirming a message of unknown
-- result ("needs_check") as really sent can record its sent_mode too. Without this, that contact's
-- later follow-ups and answers stayed blocked for good, because they could not tell test and live apart.
alter table messages add column attempt_mode text check (attempt_mode in ('test', 'live'));

-- Only the server may set this, same rule as sent_mode itself.
create function guard_attempt_mode() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (case when tg_op = 'INSERT' then new.attempt_mode is not null
                                      else new.attempt_mode is distinct from old.attempt_mode end) then
    raise exception 'only the server records sending';
  end if;
  return new;
end $$;
create trigger guard_attempt_mode before insert or update on messages
  for each row execute function guard_attempt_mode();

-- The owner is allowed to set sent_mode themselves in exactly one safe case: confirming a message of
-- unknown result as really sent, and only to the exact mode that was recorded when it was claimed.
create or replace function guard_sent_mode() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'needs_check' and new.status = 'sent'
     and new.sent_mode is not distinct from new.attempt_mode then
    return new;
  end if;
  if (case when tg_op = 'INSERT' then new.sent_mode is not null else new.sent_mode is distinct from old.sent_mode end) then
    raise exception 'only the server records sending';
  end if;
  return new;
end $$;

-- The owner's answer to "did this really send?" for a message of unknown result. All or nothing.
create function confirm_uncertain_send(p_workspace uuid, p_message uuid, p_sent boolean) returns void
language plpgsql security invoker set search_path = public as $$
declare
  m messages;
begin
  if not is_member(p_workspace) then raise exception 'message_not_found' using errcode = 'P0002'; end if;
  select * into m from messages where id = p_message and workspace_id = p_workspace and status = 'needs_check' for update;
  if m.id is null then raise exception 'message_not_waiting' using errcode = 'P0002'; end if;

  if p_sent then
    update messages set status = 'sent', sent_at = coalesce(m.claimed_at, now()), sent_mode = m.attempt_mode, error = null
      where id = p_message;
    if m.kind = 'outreach' then
      update companies set status = 'contacted'
        where id = (select company_id from contacts where id = m.contact_id) and workspace_id = p_workspace and status = 'new';
    end if;
  else
    update messages set status = 'failed', error = 'You looked in the mailbox and it was not there.' where id = p_message;
  end if;
end $$;
revoke all on function guard_attempt_mode(), confirm_uncertain_send(uuid, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function confirm_uncertain_send(uuid, uuid, boolean) to authenticated;
