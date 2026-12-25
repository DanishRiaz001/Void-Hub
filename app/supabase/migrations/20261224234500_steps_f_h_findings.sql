-- Steps F and H, after findings were added. Replaces two functions; who may call them stays the same.

-- A company that a search found becomes a lead when the owner adds it by hand, instead of being refused as known.
create or replace function add_lead(p_workspace uuid, p_lead jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_company uuid;
begin
  update public.companies set
      is_finding = false, name = p_lead->>'name', source_url = p_lead->>'source_url',
      country = coalesce(p_lead->>'country', country), city = coalesce(p_lead->>'city', city),
      buyer_type = coalesce(p_lead->>'buyer_type', buyer_type)
    where workspace_id = p_workspace and domain = p_lead->>'domain' and is_finding
    returning id into v_company;
  if v_company is null then
    insert into public.companies (workspace_id, name, domain, country, city, buyer_type, source_url)
      values (p_workspace, p_lead->>'name', p_lead->>'domain', p_lead->>'country', p_lead->>'city',
              p_lead->>'buyer_type', p_lead->>'source_url')
      returning id into v_company;
  end if;

  update public.contacts set
      full_name = coalesce(p_lead->>'full_name', full_name), role = coalesce(p_lead->>'role', role),
      phone = coalesce(p_lead->>'phone', phone), social_url = coalesce(p_lead->>'social_url', social_url),
      source_url = p_lead->>'source_url'
    where company_id = v_company and email = p_lead->>'email';
  if not found then
    insert into public.contacts (workspace_id, company_id, full_name, role, email, phone, social_url, source_url)
      values (p_workspace, v_company, p_lead->>'full_name', p_lead->>'role', p_lead->>'email',
              p_lead->>'phone', p_lead->>'social_url', p_lead->>'source_url');
  end if;
  return v_company;
end $$;

-- The same as before, and it also cleans what was read from the website.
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
        what_they_sell = regexp_replace(what_they_sell, p, '(removed)', 'gi')
      where id = c.company_id and (notes ~* p or fit_reason ~* p or what_they_sell ~* p);
  end loop;
  -- Parts of a name are common words, so they are removed only near this company and only as written.
  foreach p in array v_name_parts loop
    update public.activity set
        action = regexp_replace(action, p, '(removed)', 'g'), detail = regexp_replace(detail, p, '(removed)', 'g')
      where workspace_id = p_workspace and (company_id = c.company_id or company_id is null) and (action ~ p or detail ~ p);
    update public.companies set
        notes = regexp_replace(notes, p, '(removed)', 'g'), fit_reason = regexp_replace(fit_reason, p, '(removed)', 'g'),
        what_they_sell = regexp_replace(what_they_sell, p, '(removed)', 'g')
      where id = c.company_id and (notes ~ p or fit_reason ~ p or what_they_sell ~ p);
  end loop;
end $$;
