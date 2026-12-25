-- Steps F and H: add a lead, stop a company for good, and delete a person's data.

-- Every name, email, phone and social link a contact has had, so that deleting the person can clean the history too.
-- The trigger fills this in. What a signed-in person writes here is ignored.
alter table contacts add column past_values text[] not null default '{}';

create function keep_past_values() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.past_values := '{}';
    return new;
  end if;
  new.past_values := array(
    select distinct v from unnest(
      old.past_values
      || case when new.full_name is distinct from old.full_name then array[old.full_name] end
      || case when new.email is distinct from old.email then array[old.email] end
      || case when new.phone is distinct from old.phone then array[old.phone] end
      || case when new.social_url is distinct from old.social_url then array[old.social_url] end
    ) as v where v is not null
  );
  return new;
end $$;
create trigger keep_past_values before insert or update on contacts
  for each row execute function keep_past_values();

-- A stopped company stays stopped, whoever changes the status later.
create function keep_stopped() returns trigger language plpgsql set search_path = '' as $$
begin
  new.status := 'stopped';
  return new;
end $$;
create trigger keep_stopped before update on companies
  for each row when (old.status = 'stopped' and new.status <> 'stopped') execute function keep_stopped();

-- An address that is added to a stopped company later is blocked too.
create function block_address_of_stopped() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.companies where id = new.company_id and status = 'stopped') then
    insert into public.suppressions (workspace_id, email, reason)
      values (new.workspace_id, new.email, 'the company is stopped') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger block_address_of_stopped after insert or update on contacts
  for each row when (new.email is not null) execute function block_address_of_stopped();

-- The lock on the company makes an approval wait for a stop that is happening at the same moment.
create function refuse_stopped_contact() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
  v_email text;
begin
  select co.status, c.email into v_status, v_email
    from public.contacts c join public.companies co on co.id = c.company_id
    where c.id = new.contact_id for share of co;
  if v_status = 'stopped' or exists (
    select 1 from public.suppressions where workspace_id = new.workspace_id and email = v_email
  ) then
    raise exception 'do not contact: this company or address is stopped';
  end if;
  return new;
end $$;
create trigger refuse_stopped_contact before insert or update on messages
  for each row when (new.status = 'approved') execute function refuse_stopped_contact();

create function add_lead(p_workspace uuid, p_lead jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_company uuid;
begin
  insert into public.companies (workspace_id, name, domain, country, city, buyer_type, source_url)
    values (p_workspace, p_lead->>'name', p_lead->>'domain', p_lead->>'country', p_lead->>'city',
            p_lead->>'buyer_type', p_lead->>'source_url')
    returning id into v_company;
  insert into public.contacts (workspace_id, company_id, full_name, role, email, phone, social_url, source_url)
    values (p_workspace, v_company, p_lead->>'full_name', p_lead->>'role', p_lead->>'email',
            p_lead->>'phone', p_lead->>'social_url', p_lead->>'source_url');
  return v_company;
end $$;

-- Messages are locked before the company, in the same order as an approval, so the two cannot block each other.
create function stop_company(p_workspace uuid, p_company uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.messages m join public.contacts c on c.id = m.contact_id
    where c.company_id = p_company and c.workspace_id = p_workspace and m.status in ('draft', 'approved')
    for update of m;
  update public.companies set status = 'stopped' where id = p_company and workspace_id = p_workspace;
  if not found then raise exception 'lead_not_found' using errcode = 'P0002'; end if;

  insert into public.suppressions (workspace_id, email, reason)
    select p_workspace, a.email, 'you stopped this company'
    from public.contacts c
    cross join lateral (
      select c.email union select v from unnest(c.past_values) as v where v ~ '^[^@\s/]+@[^@\s/]+$'
    ) as a(email)
    where c.company_id = p_company and c.workspace_id = p_workspace and a.email is not null
    on conflict do nothing;
  update public.messages m set status = 'cancelled' from public.contacts c
    where c.id = m.contact_id and c.company_id = p_company and c.workspace_id = p_workspace
      and m.status in ('draft', 'approved');
end $$;

-- Safety rule 12. Messages and replies go with the contact. The history stays, without the person in it.
create function delete_contact(p_workspace uuid, p_contact uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.contacts;
  v text;
  p text;
  v_digits text;
  v_exact text[] := '{}';
  v_name_parts text[] := '{}';
begin
  if not public.is_member(p_workspace) then raise exception 'contact_not_found' using errcode = 'P0002'; end if;
  select * into c from public.contacts where id = p_contact and workspace_id = p_workspace for update;
  if c.id is null then raise exception 'contact_not_found' using errcode = 'P0002'; end if;

  perform 1 from public.messages where contact_id = c.id for update;
  if exists (select 1 from public.messages
             where contact_id = c.id and status = 'sending' and claimed_at > now() - interval '15 minutes') then
    raise exception 'message_is_being_sent' using errcode = '55006';
  end if;

  foreach v in array array_remove(c.past_values || array[c.full_name, c.email, c.phone, c.social_url], null) loop
    v := btrim(v);
    v_digits := regexp_replace(v, '\D', '', 'g');
    if length(v) < 2 then continue; end if;
    if v !~ '[[:alpha:]]' and length(v_digits) >= 6 then
      v_exact := v_exact || ('\+?\(?' || array_to_string(regexp_split_to_array(v_digits, ''), '[^[:alnum:]]{0,3}') || '(?!\d)');
      continue;
    end if;
    p := regexp_replace(v, '([\\.*+?^$(){}|\[\]])', '\\\1', 'g');
    v_exact := v_exact || ('(?<![[:alnum:]])' || p || '(?![[:alnum:]])');
    if v !~ '[@/]' then
      v_name_parts := v_name_parts || array(
        select '(?<![[:alnum:]])' || part || '(?![[:alnum:]])'
        from regexp_split_to_table(p, '\s+') as part where length(part) >= 2
      );
    end if;
  end loop;

  delete from public.jobs where workspace_id = p_workspace
    and (strpos(payload::text, c.id::text) > 0 or strpos(lower(payload::text), c.email) > 0);
  delete from public.contacts where id = c.id;
  -- After the delete, so that blocking this address does not stop the other people at the company.
  if c.email is not null then
    insert into public.suppressions (workspace_id, email, reason)
      values (p_workspace, c.email, 'contact deleted') on conflict do nothing;
  end if;

  foreach p in array v_exact loop
    update public.activity set
        action = regexp_replace(action, p, '(removed)', 'gi'), detail = regexp_replace(detail, p, '(removed)', 'gi')
      where workspace_id = p_workspace and (action ~* p or detail ~* p);
    update public.companies set
        notes = regexp_replace(notes, p, '(removed)', 'gi'), fit_reason = regexp_replace(fit_reason, p, '(removed)', 'gi')
      where id = c.company_id and (notes ~* p or fit_reason ~* p);
  end loop;
  -- Parts of a name are common words, so they are removed only near this company and only as written.
  foreach p in array v_name_parts loop
    update public.activity set
        action = regexp_replace(action, p, '(removed)', 'g'), detail = regexp_replace(detail, p, '(removed)', 'g')
      where workspace_id = p_workspace and (company_id = c.company_id or company_id is null) and (action ~ p or detail ~ p);
    update public.companies set
        notes = regexp_replace(notes, p, '(removed)', 'g'), fit_reason = regexp_replace(fit_reason, p, '(removed)', 'g')
      where id = c.company_id and (notes ~ p or fit_reason ~ p);
  end loop;
end $$;

revoke all on function keep_past_values(), keep_stopped(), block_address_of_stopped(), refuse_stopped_contact(),
  add_lead(uuid, jsonb), stop_company(uuid, uuid), delete_contact(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function add_lead(uuid, jsonb), stop_company(uuid, uuid), delete_contact(uuid, uuid) to authenticated;
