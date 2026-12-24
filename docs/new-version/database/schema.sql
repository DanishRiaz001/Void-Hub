-- Buyer Desk: first migration. Runs on Supabase (Postgres).
create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_test boolean not null default false,
  sender_name text,
  postal_address text,
  send_mode text not null default 'off' check (send_mode in ('off','test','live')),
  daily_cap int not null default 10 check (daily_cap between 0 and 50),
  created_at timestamptz not null default now()
);

create table members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (workspace_id, user_id)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  category text not null check (category in ('clothing','motorbike','uniform','medical')),
  description text not null default '',
  fabric text,
  sizes text[] not null default '{}',
  minimum_order int check (minimum_order > 0),
  sample_price numeric(12,2) check (sample_price >= 0),
  currency char(3) not null default 'USD',
  lead_time_days int check (lead_time_days > 0),
  certificate_needed boolean not null default false,
  certificate_path text,
  photo_paths text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table price_tiers (
  product_id uuid not null references products(id) on delete cascade,
  min_quantity int not null check (min_quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  primary key (product_id, min_quantity)
);

create table searches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  buyer_type text not null,
  country char(2) not null,
  product_id uuid references products(id) on delete set null,
  query text not null,
  repeat_daily boolean not null default false,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);

create table companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  search_id uuid references searches(id) on delete set null,
  name text not null,
  domain text not null check (domain = lower(domain) and domain !~ '^(https?:|www\.)'),
  country char(2),
  city text,
  buyer_type text,
  fit_score int check (fit_score between 1 and 10),
  fit_reason text,
  offer_product_id uuid references products(id) on delete set null,
  status text not null default 'new'
    check (status in ('new','contacted','replied','sample','won','lost','stopped')),
  source_url text,
  notes text,
  created_at timestamptz not null default now(),
  unique (workspace_id, domain)
);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  company_id uuid not null references companies(id) on delete cascade,
  full_name text,
  role text,
  email text check (email = lower(email)),
  phone text,
  social_url text,
  source_url text not null,
  found_at timestamptz not null default now(),
  permission_ok boolean not null default false,
  permission_note text,
  unique (workspace_id, email)
);

-- allowed: may send. check: a person must confirm permission first. blocked: never send.
-- A country that is not listed counts as 'check'.
create table country_rules (
  country char(2) primary key,
  rule text not null check (rule in ('allowed','check','blocked'))
);
insert into country_rules values ('US','allowed'), ('CA','check'), ('GB','check'), ('DE','blocked'), ('AT','blocked');

create table suppressions (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email text not null check (email = lower(email)),
  reason text not null default 'asked to stop',
  created_at timestamptz not null default now(),
  primary key (workspace_id, email)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  kind text not null default 'outreach' check (kind in ('outreach','reply')),
  step int not null default 1 check (step between 1 and 3),
  subject text not null,
  body text not null,
  status text not null default 'draft'
    check (status in ('draft','approved','sending','sent','failed','needs_check','cancelled')),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  approved_hash text,
  send_after timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_id text,
  thread_id text,
  error text,
  created_at timestamptz not null default now()
);
-- One first message, one follow-up on day 3 and one on day 7. Never a duplicate.
create unique index one_outreach_per_step on messages (contact_id, step) where kind = 'outreach';

create table replies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  provider_id text not null,
  body text not null,
  label text check (label in ('interested','question','later','not_interested','stop','auto_reply')),
  handled_at timestamptz,
  received_at timestamptz not null default now(),
  unique (workspace_id, provider_id)
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  company_id uuid not null references companies(id) on delete restrict,
  product_id uuid references products(id) on delete restrict,
  quantity int not null check (quantity > 0),
  unit_price numeric(12,2) check (unit_price >= 0),
  currency char(3) not null default 'USD',
  delivery_date date,
  stage text not null default 'quote'
    check (stage in ('quote','sample','deposit','making','shipped','done')),
  quote_approved_at timestamptz,
  deposit_received_at timestamptz,
  quality_approved_at timestamptz,
  balance_received_at timestamptz,
  courier text,
  tracking_number text,
  created_at timestamptz not null default now(),
  constraint quote_needs_price check (quote_approved_at is null or (unit_price is not null and delivery_date is not null)),
  constraint later_stage_needs_quote check (stage = 'quote' or quote_approved_at is not null),
  constraint making_needs_deposit check (stage not in ('making','shipped','done') or deposit_received_at is not null),
  constraint shipping_needs_checks check (stage not in ('shipped','done') or (quality_approved_at is not null and balance_received_at is not null))
);

create table jobs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type text not null check (type in ('run_search','read_website','score_company','write_draft','read_inbox')),
  payload jsonb not null default '{}',
  dedupe_key text not null,
  status text not null default 'waiting' check (status in ('waiting','running','done','failed')),
  attempts int not null default 0,
  run_after timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);

create table activity (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  company_id uuid references companies(id) on delete cascade,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- Approval is tied to the exact words. Changing them removes the approval.
create function message_hash(subject text, body text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(subject || chr(10) || body, 'UTF8')), 'hex')
$$;

create function guard_message() returns trigger language plpgsql as $$
begin
  if new.status = 'draft' then
    new.approved_by := null; new.approved_at := null; new.approved_hash := null;
  elsif new.status = 'approved' then
    if new.approved_by is null then raise exception 'approval needs a person'; end if;
    if new.subject || new.body ~ '\[[A-Z ]+\]' then raise exception 'fill in the placeholders first'; end if;
    if tg_op = 'UPDATE' and old.status = 'approved'
       and message_hash(new.subject, new.body) <> old.approved_hash then
      new.status := 'draft';
      new.approved_by := null; new.approved_at := null; new.approved_hash := null;
    else
      new.approved_at := coalesce(new.approved_at, now());
      new.approved_hash := message_hash(new.subject, new.body);
    end if;
  end if;
  return new;
end $$;
create trigger guard_message before insert or update on messages
  for each row execute function guard_message();

-- Any real reply stops the follow-ups. "Stop" also blocks the address for good.
create function on_reply() returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  if new.label = 'auto_reply' then return new; end if;
  update messages set status = 'cancelled'
    where contact_id = new.contact_id and kind = 'outreach' and status in ('draft','approved');
  update companies set status = 'replied'
    where id = (select company_id from contacts where id = new.contact_id) and status in ('new','contacted');
  if new.label = 'stop' then
    select email into v_email from contacts where id = new.contact_id;
    if v_email is not null then
      insert into suppressions (workspace_id, email) values (new.workspace_id, v_email) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
create trigger on_reply after insert or update of label on replies
  for each row execute function on_reply();

create function on_suppression() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update messages m set status = 'cancelled' from contacts c
    where c.id = m.contact_id and c.workspace_id = new.workspace_id and c.email = new.email
      and m.status in ('draft','approved');
  update companies set status = 'stopped' where id in
    (select company_id from contacts where workspace_id = new.workspace_id and email = new.email);
  return new;
end $$;
create trigger on_suppression after insert on suppressions
  for each row execute function on_suppression();

-- The ONLY way to get a message to send. Every safety rule is checked here, in one step.
create function claim_next_message(p_workspace uuid) returns setof messages
language plpgsql security definer set search_path = public as $$
declare w workspaces; v_used int; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_workspace::text));
  select * into w from workspaces where id = p_workspace;
  if w.id is null or w.send_mode = 'off' or w.sender_name is null or w.postal_address is null then return; end if;

  select count(*) into v_used from messages
    where workspace_id = p_workspace and claimed_at > now() - interval '24 hours';
  if v_used >= w.daily_cap then return; end if;

  select m.id into v_id
  from messages m
  join contacts c on c.id = m.contact_id
  join companies co on co.id = c.company_id
  left join country_rules r on r.country = co.country
  left join products p on p.id = m.product_id
  where m.workspace_id = p_workspace
    and m.status = 'approved'
    and m.approved_hash = message_hash(m.subject, m.body)
    and m.send_after <= now()
    and c.email is not null
    and co.status <> 'stopped'
    and not exists (select 1 from suppressions s where s.workspace_id = p_workspace and s.email = c.email)
    and (m.kind = 'reply'
         or coalesce(r.rule, 'check') = 'allowed'
         or (coalesce(r.rule, 'check') = 'check' and c.permission_ok))
    and (p.id is null or not p.certificate_needed or p.certificate_path is not null)
  order by (m.kind = 'reply') desc, m.send_after
  limit 1 for update of m skip locked;

  if v_id is null then return; end if;
  return query update messages set status = 'sending', claimed_at = now() where id = v_id returning *;
end $$;
revoke all on function claim_next_message(uuid) from public, anon, authenticated;
grant execute on function claim_next_message(uuid) to service_role;

-- People see only their own workspace.
create function is_member(p_workspace uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where workspace_id = p_workspace and user_id = auth.uid())
$$;

do $$
declare t text;
begin
  foreach t in array array['products','searches','companies','contacts','suppressions','messages','replies','orders'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for all to authenticated using (is_member(workspace_id)) with check (is_member(workspace_id))', t);
  end loop;
  foreach t in array array['jobs','activity'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_rows on %I for select to authenticated using (is_member(workspace_id))', t);
  end loop;
end $$;
alter table workspaces enable row level security;
create policy own_read on workspaces for select to authenticated using (is_member(id));
create policy own_update on workspaces for update to authenticated using (is_member(id)) with check (is_member(id));
alter table members enable row level security;
create policy own_read on members for select to authenticated using (user_id = auth.uid());
alter table price_tiers enable row level security;
create policy own_rows on price_tiers for all to authenticated
  using (exists (select 1 from products p where p.id = product_id and is_member(p.workspace_id)))
  with check (exists (select 1 from products p where p.id = product_id and is_member(p.workspace_id)));
alter table country_rules enable row level security;
create policy read_all on country_rules for select to authenticated using (true);
