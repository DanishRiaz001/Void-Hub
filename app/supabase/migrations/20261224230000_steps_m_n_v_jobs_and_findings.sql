-- Steps M, N and V: the job queue, companies that are found but not saved yet, and first drafts.

alter table jobs drop constraint jobs_type_check;
alter table jobs add constraint jobs_type_check check (type in (
  'run_search', 'read_website', 'score_company', 'write_draft', 'read_inbox',
  'send_messages', 'prepare_follow_ups', 'remind_orders'));
alter table jobs
  add column site text,
  add column claim_id uuid,
  add column started_at timestamptz,
  add column finished_at timestamptz;
create index jobs_to_do on jobs (run_after) where status in ('waiting', 'running');
create index jobs_of_search on jobs (workspace_id, (payload->>'search_id'));
-- Two workers can never read the same website at the same time.
create unique index one_reader_per_site on jobs (site) where status = 'running' and site is not null;

-- A finding is a search result that the owner has not saved. Leads shows only is_finding = false.
alter table companies
  add column is_finding boolean not null default false,
  add column what_they_sell text,
  add column read_problem text;
create index companies_of_search on companies (search_id);

alter table searches add column last_result jsonb;
create unique index one_row_per_search on searches (workspace_id, buyer_type, country, product_id);

-- p_restart: a finished job with the same key starts again when its status is listed here.
create function enqueue_jobs(p_workspace uuid, p_jobs jsonb, p_restart text[] default '{}') returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  insert into public.jobs as j (workspace_id, type, payload, dedupe_key, site)
    select p_workspace, x.type, coalesce(x.payload, '{}'), x.dedupe_key, x.site
    from jsonb_to_recordset(p_jobs) as x(type text, payload jsonb, dedupe_key text, site text)
    on conflict (workspace_id, dedupe_key) do update set
      status = 'waiting', attempts = 0, run_after = now(), payload = excluded.payload
      where j.status = any(p_restart) and j.status in ('done', 'failed');
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create function claim_jobs(p_limit int, p_workspace uuid default null, p_types text[] default null) returns setof public.jobs
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('void_hub_claim_jobs'));

  update public.jobs set
      status = case when type = 'send_messages' or attempts >= 4 then 'failed' else 'waiting' end,
      last_error = case when type = 'send_messages'
        then 'Sending stopped halfway. Check the messages marked "needs a check".'
        else 'The work stopped halfway.' end,
      run_after = now(), finished_at = now(), claim_id = null
    where status = 'running' and started_at < now() - interval '15 minutes'
      and (p_workspace is null or workspace_id = p_workspace);

  return query
  with free as (
    select j.id, j.run_after, (j.type in ('send_messages', 'read_inbox')) as is_mail,
      row_number() over (partition by coalesce(j.site, j.id::text) order by j.run_after, j.id) as place
    from public.jobs j
    where j.status = 'waiting' and j.run_after <= now()
      and (p_workspace is null or j.workspace_id = p_workspace)
      and (p_types is null or j.type = any(p_types))
      and (j.site is null or not exists (
        select 1 from public.jobs o where o.site = j.site and o.id <> j.id
          and (o.status = 'running' or o.finished_at > now() - interval '10 seconds')))
  ), picked as (
    select id from free where place = 1 order by is_mail desc, run_after, id limit greatest(p_limit, 0)
  )
  update public.jobs j set status = 'running', attempts = j.attempts + 1, started_at = now(),
      finished_at = null, claim_id = gen_random_uuid()
    from picked where j.id = picked.id and j.status = 'waiting'
    returning j.*;
end $$;

-- Safe to run twice: adds the reading jobs that are missing and starts the failed ones again.
create function continue_search(p_workspace uuid, p_search uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.jobs set status = 'waiting', attempts = 0, run_after = now()
    where workspace_id = p_workspace and payload->>'search_id' = p_search::text
      and type in ('read_website', 'score_company') and status = 'failed';
  insert into public.jobs (workspace_id, type, payload, dedupe_key, site)
    select p_workspace, 'read_website', jsonb_build_object('search_id', p_search, 'company_id', c.id),
      'read_website:' || c.id, c.domain
    from public.companies c
    where c.workspace_id = p_workspace and c.search_id = p_search and c.status = 'new'
      and c.fit_score is null and c.read_problem is null
    on conflict (workspace_id, dedupe_key) do nothing;
end $$;

-- Saves what was read and plans the scoring, together or not at all.
create function save_company_reading(p_workspace uuid, p_company uuid, p_facts jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  c public.companies;
  v_emails text[];
begin
  select * into c from public.companies where id = p_company and workspace_id = p_workspace for update;
  if c.id is null or c.status <> 'new' then return 'not_needed'; end if;
  if exists (select 1 from public.jobs where workspace_id = p_workspace and dedupe_key = 'score_company:' || p_company) then
    return 'not_needed';
  end if;

  select coalesce(array_agg(x.email), '{}') into v_emails
    from jsonb_to_recordset(p_facts->'contacts') as x(email text) where x.email is not null;
  if exists (select 1 from public.suppressions where workspace_id = p_workspace and email = any(v_emails)) then
    update public.companies set status = 'stopped' where id = p_company;
    return 'blocked';
  end if;
  if exists (select 1 from public.contacts
             where workspace_id = p_workspace and email = any(v_emails) and company_id <> p_company) then
    update public.companies set read_problem = 'known_email' where id = p_company;
    return 'known';
  end if;

  update public.companies set
      name = case when is_finding then coalesce(p_facts->>'company_name', name) else name end,
      country = coalesce(country, p_facts->>'country'),
      city = coalesce(city, p_facts->>'city'),
      buyer_type = coalesce(buyer_type, p_facts->>'buyer_type'),
      what_they_sell = p_facts->>'what_they_sell',
      read_problem = null
    where id = p_company;
  insert into public.contacts (workspace_id, company_id, full_name, role, email, phone, social_url, source_url)
    select p_workspace, p_company, x.full_name, x.role, x.email, x.phone, x.social_url, x.source_url
    from jsonb_to_recordset(p_facts->'contacts')
      as x(full_name text, role text, email text, phone text, social_url text, source_url text)
    limit 10
    on conflict (workspace_id, email) do nothing;
  insert into public.jobs (workspace_id, type, payload, dedupe_key)
    values (p_workspace, 'score_company',
      jsonb_build_object('search_id', c.search_id, 'company_id', p_company), 'score_company:' || p_company);
  return 'saved';
end $$;

-- Who may get a first message written: every rule of step N in one place.
create function leads_to_write(p_workspace uuid, p_company uuid default null)
returns table (company_id uuid, contact_id uuid, product_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct on (co.id) co.id, c.id, p.id
  from public.companies co
  join public.workspaces w on w.id = co.workspace_id
  join public.contacts c on c.company_id = co.id
  join public.products p on p.id = co.offer_product_id
  left join public.country_rules r on r.country = co.country
  where co.workspace_id = p_workspace and (p_company is null or co.id = p_company)
    and not co.is_finding and co.status = 'new' and co.fit_score >= 7 and btrim(co.what_they_sell) <> ''
    and btrim(w.sender_name) <> ''
    and c.email is not null
    and (coalesce(r.rule, 'check') = 'allowed' or (coalesce(r.rule, 'check') = 'check' and c.permission_ok))
    and p.is_active and (not p.certificate_needed or p.certificate_path is not null)
    and not exists (select 1 from public.suppressions s where s.workspace_id = p_workspace and s.email = c.email)
    and not exists (select 1 from public.messages m join public.contacts o on o.id = m.contact_id where o.company_id = co.id)
    and not exists (select 1 from public.replies a join public.contacts o on o.id = a.contact_id where o.company_id = co.id)
  order by co.id, (c.full_name is not null) desc, c.found_at, c.id
$$;

create function enqueue_drafts(p_workspace uuid, p_companies uuid[] default null) returns int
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
  return v_count;
end $$;

-- The rules are checked again here, because the owner may have stopped the company while the AI was writing.
create function save_first_draft(
  p_workspace uuid, p_company uuid, p_contact uuid, p_product uuid, p_subject text, p_body text, p_send_after timestamptz
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.companies where id = p_company and workspace_id = p_workspace for update;
  if not exists (select 1 from public.leads_to_write(p_workspace, p_company) l
                 where l.contact_id = p_contact and l.product_id = p_product) then
    return false;
  end if;
  insert into public.messages (workspace_id, contact_id, product_id, kind, step, subject, body, send_after)
    values (p_workspace, p_contact, p_product, 'outreach', 1, p_subject, p_body, p_send_after)
    on conflict (contact_id, step) where kind = 'outreach' do nothing;
  return found;
end $$;

-- Safety rule 12: a deleted person's name also leaves the sentence that was read from the website.
create function clean_what_they_sell() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.companies set what_they_sell = replace(what_they_sell, old.full_name, '(removed)')
    where id = old.company_id and strpos(what_they_sell, old.full_name) > 0;
  return old;
end $$;
create trigger clean_what_they_sell after delete on contacts
  for each row when (length(old.full_name) > 1) execute function clean_what_they_sell();

-- A finding becomes a lead when somebody works on it in another way, for example with an import.
create function finding_becomes_lead() returns trigger language plpgsql set search_path = '' as $$
begin
  new.is_finding := false;
  return new;
end $$;
create trigger finding_becomes_lead before update on companies
  for each row when (new.is_finding and new.status not in ('new', 'stopped')) execute function finding_becomes_lead();

create function person_added_by_hand() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    update public.companies set is_finding = false where id = new.company_id and is_finding;
  end if;
  return new;
end $$;
create trigger person_added_by_hand after insert on contacts
  for each row execute function person_added_by_hand();

revoke all on function finding_becomes_lead(), person_added_by_hand(), enqueue_jobs(uuid, jsonb, text[]), claim_jobs(int, uuid, text[]), continue_search(uuid, uuid),
  save_company_reading(uuid, uuid, jsonb), leads_to_write(uuid, uuid), enqueue_drafts(uuid, uuid[]),
  save_first_draft(uuid, uuid, uuid, uuid, text, text, timestamptz), clean_what_they_sell()
  from public, anon, authenticated, service_role;
grant execute on function enqueue_jobs(uuid, jsonb, text[]), claim_jobs(int, uuid, text[]), continue_search(uuid, uuid),
  save_company_reading(uuid, uuid, jsonb), leads_to_write(uuid, uuid), enqueue_drafts(uuid, uuid[]),
  save_first_draft(uuid, uuid, uuid, uuid, text, text, timestamptz)
  to service_role;
