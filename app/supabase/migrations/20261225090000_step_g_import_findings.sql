-- Step G, after findings were added. A search result that is also in the file becomes a lead with the details from the file.
-- Who may call this stays the same. A lead without an email has nothing to compare, so it is added only together with its new company.
create or replace function import_leads(p_workspace uuid, p_blocks jsonb, p_companies jsonb, p_contacts jsonb, p_raises jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_order constant text[] := array['new','contacted','replied','sample','lost','won','stopped'];
  v_blocked int;
  v_new uuid[];
  v_raise jsonb;
  v_raised int;
  v_people int;
  v_cancelled int;
begin
  perform pg_advisory_xact_lock(hashtext('import:' || p_workspace::text));

  insert into public.suppressions (workspace_id, email, reason)
    select p_workspace, b.email, b.reason from jsonb_to_recordset(p_blocks) as b(email text, reason text)
    order by b.email on conflict do nothing;
  get diagnostics v_blocked = row_count;

  with added as (
    insert into public.companies as companies (workspace_id, name, domain, country, city, buyer_type, status, notes, created_at)
      select p_workspace, c.name, c.domain, c.country, c.city, c.buyer_type, c.status, c.notes, coalesce(c.created_at, now())
      from jsonb_to_recordset(p_companies) as c(name text, domain text, country text, city text, buyer_type text,
                                                status text, notes text, created_at timestamptz)
      order by c.domain on conflict (workspace_id, domain) do update set
        is_finding = false, name = excluded.name, status = excluded.status, notes = excluded.notes,
        country = coalesce(excluded.country, companies.country), city = coalesce(excluded.city, companies.city),
        buyer_type = coalesce(excluded.buyer_type, companies.buyer_type)
        where companies.is_finding
      returning id
  ) select coalesce(array_agg(id), '{}') into v_new from added;

  select coalesce(jsonb_object_agg(id, wanted), '{}') into v_raise from (
    select co.id, max(array_position(v_order, r.status)) as wanted
    from jsonb_to_recordset(p_raises) as r(by text, value text, status text)
    left join public.contacts c on r.by = 'email' and c.workspace_id = p_workspace and c.email = r.value
    join public.companies co on co.workspace_id = p_workspace
      and ((r.by = 'domain' and co.domain = r.value) or (r.by = 'email' and co.id = c.company_id))
    group by co.id, co.status
    having max(array_position(v_order, r.status)) > array_position(v_order, co.status)
  ) as stronger;

  -- The old app already wrote to these people, so a waiting first message would be the second one.
  update public.messages m set status = 'cancelled' from public.contacts c
    where m.workspace_id = p_workspace and c.id = m.contact_id and m.kind = 'outreach' and m.status in ('draft', 'approved')
      and (v_raise ? c.company_id::text
           or (m.step = 1 and c.email in (
             select r.value from jsonb_to_recordset(p_raises) as r(by text, value text, status text)
             where r.by = 'email' and r.status <> 'new')));
  get diagnostics v_cancelled = row_count;

  update public.companies co set status = v_order[(v_raise ->> co.id::text)::int]
    where co.workspace_id = p_workspace and v_raise ? co.id::text
      and (v_raise ->> co.id::text)::int > array_position(v_order, co.status);
  get diagnostics v_raised = row_count;

  insert into public.contacts as contacts (workspace_id, company_id, full_name, role, email, phone, social_url, source_url)
    select p_workspace, co.id, c.full_name, c.role, c.email, c.phone, c.social_url, c.source_url
    from jsonb_to_recordset(p_contacts) as c(domain text, full_name text, role text, email text, phone text,
                                             social_url text, source_url text)
    join public.companies co on co.workspace_id = p_workspace and co.domain = c.domain
    where c.email is not null or co.id = any (v_new)
    order by c.email on conflict (workspace_id, email) do update set
      full_name = coalesce(excluded.full_name, contacts.full_name), role = coalesce(excluded.role, contacts.role),
      phone = coalesce(excluded.phone, contacts.phone), social_url = coalesce(excluded.social_url, contacts.social_url)
      where contacts.company_id = any (v_new);
  get diagnostics v_people = row_count;

  return jsonb_build_object('companies', cardinality(v_new), 'people', v_people, 'blocked', v_blocked,
                            'raised', v_raised, 'cancelled', v_cancelled);
end $$;
