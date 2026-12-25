-- A search for a product that the owner typed, and what kind of business was found.

alter table searches add column product_text text not null default '' check (length(product_text) <= 60);
drop index one_row_per_search;
create unique index one_row_per_search on searches (workspace_id, buyer_type, country, product_id, product_text);

alter table companies
  add column business_kind text check (business_kind in (
    'own_brand', 'shop', 'team_or_club_supplier', 'print_or_promo', 'uniform_or_workwear', 'distributor', 'medical_supplier',
    'manufacturer_competitor', 'marketplace', 'directory_or_article', 'big_chain', 'service_only', 'not_a_business', 'unclear')),
  add column could_buy text check (could_buy in ('yes', 'maybe', 'no')),
  add column business_evidence text,
  add column buy_signals text[] not null default '{}';

-- The three functions below are as before, with the new columns added. Who may call them stays the same.
create or replace function save_company_reading(p_workspace uuid, p_company uuid, p_facts jsonb) returns text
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
      business_kind = p_facts->'judgement'->>'kind',
      could_buy = p_facts->'judgement'->>'could_buy',
      business_evidence = nullif(btrim(p_facts->'judgement'->>'evidence'), ''),
      buy_signals = array(select jsonb_array_elements_text(coalesce(p_facts->'judgement'->'signals', '[]'))),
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

create or replace function delete_contact(p_workspace uuid, p_contact uuid) returns void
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
        notes = regexp_replace(notes, p, '(removed)', 'gi'), fit_reason = regexp_replace(fit_reason, p, '(removed)', 'gi'),
        what_they_sell = regexp_replace(what_they_sell, p, '(removed)', 'gi'),
        business_evidence = regexp_replace(business_evidence, p, '(removed)', 'gi')
      where id = c.company_id and (notes ~* p or fit_reason ~* p or what_they_sell ~* p or business_evidence ~* p);
  end loop;
  -- Parts of a name are common words, so they are removed only near this company and only as written.
  foreach p in array v_name_parts loop
    update public.activity set
        action = regexp_replace(action, p, '(removed)', 'g'), detail = regexp_replace(detail, p, '(removed)', 'g')
      where workspace_id = p_workspace and (company_id = c.company_id or company_id is null) and (action ~ p or detail ~ p);
    update public.companies set
        notes = regexp_replace(notes, p, '(removed)', 'g'), fit_reason = regexp_replace(fit_reason, p, '(removed)', 'g'),
        what_they_sell = regexp_replace(what_they_sell, p, '(removed)', 'g'),
        business_evidence = regexp_replace(business_evidence, p, '(removed)', 'g')
      where id = c.company_id and (notes ~ p or fit_reason ~ p or what_they_sell ~ p or business_evidence ~ p);
  end loop;
end $$;

create or replace function clean_what_they_sell() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.companies set
      what_they_sell = replace(what_they_sell, old.full_name, '(removed)'),
      business_evidence = replace(business_evidence, old.full_name, '(removed)')
    where id = old.company_id and (strpos(what_they_sell, old.full_name) > 0 or strpos(business_evidence, old.full_name) > 0);
  return old;
end $$;
