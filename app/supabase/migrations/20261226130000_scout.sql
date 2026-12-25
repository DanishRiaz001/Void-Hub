-- The scout: looks for gaps in the searches and for new businesses. It only finds and scores, it never writes to anybody.

create table scout_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  is_on boolean not null default false,
  daily_searches int not null default 20 check (daily_searches between 0 and 100),
  word_turn int not null default 0,
  phrase_turn int not null default 0,
  last_run_at timestamptz,
  last_result jsonb
);

-- Web searches used on one day, in Pakistan time.
create table scout_days (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  day date not null,
  used int not null check (used >= 0),
  primary key (workspace_id, day)
);

create table scout_finds (
  company_id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source text not null check (source in ('web_search', 'certificate')),
  first_seen timestamptz not null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint scout_finds_company_same_ws foreign key (workspace_id, company_id) references companies (workspace_id, id) on delete cascade
);
create index scout_finds_newest on scout_finds (workspace_id, first_seen desc);

alter table scout_settings enable row level security;
alter table scout_days enable row level security;
alter table scout_finds enable row level security;
create policy own_rows on scout_settings for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id));
create policy own_rows on scout_days for select to authenticated using (is_member(workspace_id));
create policy own_rows on scout_finds for select to authenticated using (is_member(workspace_id));

-- The owner sets two things. The rest is written by the server.
grant select on scout_settings, scout_days, scout_finds to authenticated;
grant insert (workspace_id, is_on, daily_searches), update (workspace_id, is_on, daily_searches) on scout_settings to authenticated;
grant select, insert, update, delete on scout_settings, scout_days, scout_finds to service_role;

-- Checks the allowance and counts the searches in one statement, so two workers can never pass it.
create function take_scout_searches(p_workspace uuid, p_day date, p_count int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_count < 1 then return false; end if;
  insert into public.scout_days as d (workspace_id, day, used)
    select s.workspace_id, p_day, p_count from public.scout_settings s
    where s.workspace_id = p_workspace and s.is_on and p_count <= s.daily_searches
    on conflict (workspace_id, day) do update set used = d.used + excluded.used
      where d.used + excluded.used <= (select s.daily_searches from public.scout_settings s where s.workspace_id = d.workspace_id);
  return found;
end $$;

-- What was searched before for our own products, and how many good matches it brought. A product that the owner typed is not a gap.
create function scout_searches(p_workspace uuid)
returns table (id uuid, buyer_type text, country text, product_id uuid, searched_at timestamptz, finished boolean, added int, good int)
language sql stable set search_path = '' as $$
  select s.id, s.buyer_type, s.country::text, s.product_id, coalesce(s.last_run_at, s.created_at), s.last_result is not null,
    coalesce((s.last_result->>'added')::int, 0),
    (select count(*)::int from public.companies c where c.search_id = s.id and c.workspace_id = p_workspace and c.fit_score >= 7)
  from public.searches s
  where s.workspace_id = p_workspace and s.product_id is not null and s.product_text = ''
$$;

-- Saves new companies, marks them as new and plans their reading, together or not at all.
create function save_scout_finds(p_workspace uuid, p_search uuid, p_finds jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  with given as (
    select distinct on (x.domain) x.*
    from jsonb_to_recordset(p_finds) as x(domain text, name text, source_url text, source text, first_seen timestamptz, reason text)
    where not exists (
      select 1 from public.suppressions s where s.workspace_id = p_workspace
        and (split_part(s.email, '@', 2) = x.domain or right(split_part(s.email, '@', 2), length(x.domain) + 1) = '.' || x.domain))
    order by x.domain, x.first_seen
  ), added as (
    insert into public.companies (workspace_id, search_id, name, domain, source_url, is_finding)
      select p_workspace, p_search, g.name, g.domain, g.source_url, true from given g
      on conflict (workspace_id, domain) do nothing
      returning id, domain
  )
  insert into public.scout_finds (company_id, workspace_id, source, first_seen, reason)
    select a.id, p_workspace, g.source, g.first_seen, g.reason from added a join given g on g.domain = a.domain;
  get diagnostics v_count = row_count;
  if v_count > 0 then perform public.continue_search(p_workspace, p_search); end if;
  return v_count;
end $$;

revoke all on function take_scout_searches(uuid, date, int), scout_searches(uuid), save_scout_finds(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function take_scout_searches(uuid, date, int), save_scout_finds(uuid, uuid, jsonb) to service_role;
grant execute on function scout_searches(uuid) to authenticated, service_role;
