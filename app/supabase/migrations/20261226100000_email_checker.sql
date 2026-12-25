-- The email checker: how good a first message or follow-up is, before the owner approves it.
alter table messages
  add column check_score int check (check_score between 1 and 10),
  add column check_tips text[] not null default '{}' check (cardinality(check_tips) <= 3),
  -- The text_hash of the words that were checked. When the two differ, the check is out of date.
  add column check_hash text,
  add column checked_at timestamptz,
  add column check_improved boolean not null default false,
  -- True once a person wrote, changed or approved the words. The checker never rewrites these.
  -- Messages from before this migration count as touched, because nobody can tell anymore.
  add column touched_by_person boolean not null default true,
  add constraint check_is_complete check ((check_score is null) = (check_hash is null) and (check_score is null) = (checked_at is null));

create function guard_check() returns trigger language plpgsql set search_path = '' as $$
declare v_person boolean := auth.uid() is not null;
begin
  if v_person and (case when tg_op = 'INSERT'
        then (new.check_score, new.check_hash, new.checked_at) is distinct from (null, null, null) or new.check_tips <> '{}' or new.check_improved
        else (new.check_score, new.check_tips, new.check_hash, new.checked_at, new.check_improved)
          is distinct from (old.check_score, old.check_tips, old.check_hash, old.checked_at, old.check_improved) end) then
    raise exception 'only the server checks messages';
  end if;
  if tg_op = 'INSERT' then
    new.touched_by_person := v_person or new.status = 'approved';
  else
    new.touched_by_person := old.touched_by_person or new.status = 'approved'
      or (v_person and (new.subject, new.body) is distinct from (old.subject, old.body));
  end if;
  return new;
end $$;
create trigger guard_check before insert or update on messages
  for each row execute function guard_check();

-- Plans the check of every draft whose words were not checked yet. The words are part of the key, so the same words are planned once.
create function enqueue_checks(p_workspace uuid, p_message uuid default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.jobs (workspace_id, type, payload, dedupe_key)
    select m.workspace_id, 'check_draft', jsonb_build_object('message_id', m.id), 'check_draft:' || m.id || ':' || m.text_hash
    from public.messages m
    where m.workspace_id = p_workspace and (p_message is null or m.id = p_message)
      and m.kind = 'outreach' and m.status = 'draft' and m.check_hash is distinct from m.text_hash
    on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- A first message or follow-up that the server wrote is checked right away.
create function plan_check() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.enqueue_checks(new.workspace_id, new.id);
  return new;
end $$;
create trigger plan_check after insert on messages
  for each row when (new.kind = 'outreach' and new.status = 'draft') execute function plan_check();

-- The regular work, which asks for all companies, now also plans the checks that are missing.
create or replace function enqueue_drafts(p_workspace uuid, p_companies uuid[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.jobs as j (workspace_id, type, payload, dedupe_key)
    select p_workspace, 'write_draft', jsonb_build_object('company_id', l.company_id), 'write_draft:' || l.company_id
    from public.leads_to_write(p_workspace) l
    where p_companies is null or l.company_id = any(p_companies)
    on conflict (workspace_id, dedupe_key) do update set status = 'waiting', attempts = 0, run_after = now()
      where j.status = 'done';
  get diagnostics v_count = row_count;
  if p_companies is null then v_count := v_count + public.enqueue_checks(p_workspace); end if;
  return v_count;
end $$;

revoke all on function guard_check(), enqueue_checks(uuid, uuid), plan_check() from public, anon, authenticated, service_role;
grant execute on function enqueue_checks(uuid, uuid) to service_role;
