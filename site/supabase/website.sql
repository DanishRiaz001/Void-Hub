-- VOID SUPPLY CO. website: what buyers may see, and where their enquiries land.
--
-- Run this on the VOID HUB Supabase project AFTER VOID HUB's own migrations
-- (it uses workspaces, products, price_tiers, companies and is_member).
-- It has not been applied anywhere yet. To use it, copy it into VOID HUB's
-- supabase/migrations folder with a new timestamp.
--
-- The website only ever holds the public anon key. The anon role gets exactly
-- two things: run website_catalogue (read public product facts) and run
-- submit_website_enquiry (add one enquiry). It cannot read any table.

-- 1. Extra product fields for the website. A product appears online only when
--    it has a row here with show_on_website = true and is active in VOID HUB.
create table website_products (
  product_id uuid primary key references products(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  line text not null check (line in ('clothing','teamwear','hosiery','moto','medical')),
  summary text not null default '' check (length(summary) <= 400),
  colours text[] not null default '{}'
    check (cardinality(colours) <= 12 and array_to_string(colours, ',') ~ '^(#[0-9a-f]{6}(,#[0-9a-f]{6})*)?$'),
  specs jsonb not null default '[]' check (jsonb_typeof(specs) = 'array' and jsonb_array_length(specs) <= 16),
  options text[] not null default '{}'
    check (options <@ array['label','print','thread','drop','ruler','box','num','laser','shield','fabric']),
  -- Settings for the drawn stand-in picture, used until photos are added.
  drawing jsonb check (drawing is null or jsonb_typeof(drawing) = 'object'),
  -- Paths in the public bucket website-photos. First folder is the workspace id.
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 12),
  sample_days int check (sample_days > 0),
  bulk_weeks int check (bulk_weeks > 0),
  show_price_guide boolean not null default false,
  show_on_website boolean not null default false,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  unique (workspace_id, slug)
);

-- 2. Certificates buyers can check. Only rows with a number that have not
--    expired are ever returned, so an expired certificate leaves the site by itself.
create table website_certificates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  lines text[] not null default '{}'
    check (lines <@ array['clothing','teamwear','hosiery','moto','medical']),
  what text not null default '' check (length(what) <= 400),
  for_whom text not null default '' check (length(for_whom) <= 120),
  number text check (length(number) <= 80),
  issuer text check (length(issuer) <= 120),
  valid_until date,
  verify_url text check (verify_url is null or verify_url ~ '^https://'),
  show_on_website boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

-- 3. Enquiries from the website. VOID HUB shows these as new leads and can
--    link each one to a company once the owner has checked it.
create table website_enquiries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  reference text not null unique,
  kind text not null check (kind in ('quote','message')),
  need text,
  lines text[] not null default '{}',
  quantity text,
  styles jsonb not null default '[]',
  customise text[] not null default '{}',
  timing text,
  target_price text,
  notes text,
  message text,
  files jsonb not null default '[]',
  name text not null,
  company text,
  email text not null check (email = lower(email)),
  phone text,
  country text,
  buyer_type text,
  website text,
  marketing_opt_in boolean not null default false,
  page text,
  user_agent text,
  status text not null default 'new' check (status in ('new','handled','spam')),
  company_id uuid references companies(id) on delete set null,
  created_at timestamptz not null default now()
);
create index website_enquiries_recent on website_enquiries (workspace_id, created_at desc);
create index website_enquiries_by_email on website_enquiries (workspace_id, email, created_at desc);

-- Row security: signed-in members of the workspace manage these, nobody else.
alter table website_products enable row level security;
alter table website_certificates enable row level security;
alter table website_enquiries enable row level security;
create policy own_rows on website_products for all to authenticated
  using (is_member(workspace_id)) with check (is_member(workspace_id));
create policy own_rows on website_certificates for all to authenticated
  using (is_member(workspace_id)) with check (is_member(workspace_id));
create policy own_rows on website_enquiries for select to authenticated using (is_member(workspace_id));
create policy own_rows_update on website_enquiries for update to authenticated
  using (is_member(workspace_id)) with check (is_member(workspace_id));

-- 4. What the website reads. Only public columns, only products switched on.
create function website_catalogue(p_workspace uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', w.slug,
        'line', w.line,
        'name', p.name,
        'summary', coalesce(nullif(w.summary, ''), left(p.description, 400)),
        'colours', to_jsonb(w.colours),
        'specs', case when jsonb_array_length(w.specs) > 0 then w.specs else (
          select coalesce(jsonb_agg(jsonb_build_array(f.k, f.v)), '[]'::jsonb)
          from (values ('Fabric', p.fabric), ('Sizes', nullif(array_to_string(p.sizes, ', '), ''))) as f(k, v)
          where f.v is not null
        ) end,
        'options', to_jsonb(w.options),
        'photo_paths', to_jsonb(w.photo_paths),
        'drawing', w.drawing,
        'moq', p.minimum_order,
        'sample_days', w.sample_days,
        'bulk_weeks', coalesce(w.bulk_weeks, ceil(p.lead_time_days / 7.0)::int),
        'price_guide', case when w.show_price_guide then (
          select coalesce(jsonb_agg(jsonb_build_object(
            'from_qty', t.min_quantity,
            'price', to_char(t.unit_price, 'FM999999990.00') || ' ' || p.currency
          ) order by t.min_quantity), '[]'::jsonb)
          from public.price_tiers t where t.product_id = p.id
        ) else '[]'::jsonb end
      ) order by w.sort, p.name)
      from public.website_products w
      join public.products p on p.id = w.product_id
      where w.workspace_id = p_workspace and p.workspace_id = p_workspace
        and w.show_on_website and p.is_active
    ), '[]'::jsonb),
    'certificates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', c.name, 'lines', to_jsonb(c.lines), 'what', c.what, 'for_whom', c.for_whom,
        'number', c.number, 'issuer', c.issuer, 'valid_until', c.valid_until, 'verify_url', c.verify_url
      ) order by c.sort, c.name)
      from public.website_certificates c
      where c.workspace_id = p_workspace and c.show_on_website and c.number is not null
        and (c.valid_until is null or c.valid_until >= current_date)
    ), '[]'::jsonb)
  )
$$;

-- 5. What the website writes. Checks every field again and limits how often.
create function submit_website_enquiry(p_workspace uuid, p_enquiry jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  e jsonb := p_enquiry;
  v_kind text := e->>'kind';
  v_email text := lower(btrim(coalesce(e->>'email', '')));
  v_upload text := e->>'uploadId';
  v_id uuid := gen_random_uuid();
  v_ref text;
  f jsonb;
begin
  if jsonb_typeof(e) is distinct from 'object' or octet_length(e::text) > 65536 then
    raise exception 'bad_enquiry' using errcode = '22023';
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace) then
    raise exception 'unknown_workspace' using errcode = '22023';
  end if;
  if v_kind is null or v_kind not in ('quote', 'message') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;
  if length(btrim(coalesce(e->>'name', ''))) not between 1 and 120 then
    raise exception 'bad_name' using errcode = '22023';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(v_email) > 200 then
    raise exception 'bad_email' using errcode = '22023';
  end if;
  if v_kind = 'quote' and (length(btrim(coalesce(e->>'company', ''))) not between 1 and 160
      or length(coalesce(e->>'country', '')) not between 1 and 60) then
    raise exception 'missing_fields' using errcode = '22023';
  end if;
  if v_kind = 'message' and length(btrim(coalesce(e->>'message', ''))) not between 1 and 4000 then
    raise exception 'missing_fields' using errcode = '22023';
  end if;

  -- At most 5 enquiries a day from one email, and 200 a day in total.
  if (select count(*) from public.website_enquiries
      where workspace_id = p_workspace and email = v_email and created_at > now() - interval '1 day') >= 5
    or (select count(*) from public.website_enquiries
      where workspace_id = p_workspace and created_at > now() - interval '1 day') >= 200 then
    raise exception 'too_many_enquiries' using errcode = '54000';
  end if;

  -- Files must already be uploaded, inside this enquiry's own folder.
  if jsonb_array_length(coalesce(e->'files', '[]'::jsonb)) > 5 then
    raise exception 'too_many_files' using errcode = '22023';
  end if;
  for f in select value from jsonb_array_elements(coalesce(e->'files', '[]'::jsonb)) loop
    if v_upload is null or v_upload !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or not starts_with(coalesce(f->>'path', ''), 'enquiries/' || v_upload || '/')
      or not exists (select 1 from storage.objects o where o.bucket_id = 'enquiry-uploads' and o.name = f->>'path') then
      raise exception 'file_missing' using errcode = 'P0002';
    end if;
  end loop;

  v_ref := 'W-' || upper(substr(replace(v_id::text, '-', ''), 1, 8));
  insert into public.website_enquiries (
    id, workspace_id, reference, kind, need, lines, quantity, styles, customise, timing,
    target_price, notes, message, files, name, company, email, phone, country, buyer_type,
    website, marketing_opt_in, page, user_agent
  ) values (
    v_id, p_workspace, v_ref, v_kind,
    left(e->>'need', 40),
    coalesce(array(select left(x, 20) from jsonb_array_elements_text(coalesce(e->'lines', '[]'::jsonb)) x limit 5), '{}'),
    left(e->>'quantity', 40),
    coalesce((select jsonb_agg(jsonb_build_object('slug', left(s->>'slug', 80), 'name', left(s->>'name', 120)))
              from (select value s from jsonb_array_elements(coalesce(e->'styles', '[]'::jsonb)) limit 40) q), '[]'::jsonb),
    coalesce(array(select left(x, 40) from jsonb_array_elements_text(coalesce(e->'customise', '[]'::jsonb)) x limit 10), '{}'),
    left(e->>'timing', 40),
    left(e->>'targetPrice', 60),
    left(e->>'notes', 4000),
    left(e->>'message', 4000),
    coalesce((select jsonb_agg(jsonb_build_object('path', f2->>'path', 'name', left(f2->>'name', 200), 'size', (f2->>'size')::bigint))
              from jsonb_array_elements(coalesce(e->'files', '[]'::jsonb)) f2), '[]'::jsonb),
    left(btrim(e->>'name'), 120),
    left(btrim(e->>'company'), 160),
    v_email,
    left(e->>'phone', 40),
    left(e->>'country', 60),
    left(e->>'buyerType', 60),
    left(e->>'website', 200),
    coalesce((e->>'marketing')::boolean, false),
    left(e->>'page', 200),
    left(e->>'user_agent', 300)
  );
  return v_ref;
end $$;

-- 6. File buckets. Product photos for the website are public; buyers' uploads are private.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('website-photos', 'website-photos', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('enquiry-uploads', 'enquiry-uploads', false, 20971520,
   array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/postscript', 'application/illustrator', 'application/zip', 'application/octet-stream'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may add a file to a fresh enquiry folder, but nobody outside the desk can read, change or list them.
create policy enquiry_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'enquiry-uploads' and name ~ '^enquiries/[0-9a-f-]{36}/[^/]{1,140}$');
create policy enquiry_files_read on storage.objects for select to authenticated
  using (bucket_id = 'enquiry-uploads' and exists (
    select 1 from public.website_enquiries w
    where public.is_member(w.workspace_id)
      -- objects.name is the file path; plain "name" would mean the buyer's name in website_enquiries.
      and w.files @> jsonb_build_array(jsonb_build_object('path', objects.name))
  ));
create policy website_photos_manage on storage.objects for all to authenticated
  using (bucket_id = 'website-photos' and (storage.foldername(name))[1] in
    (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid())))
  with check (bucket_id = 'website-photos' and (storage.foldername(name))[1] in
    (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid())));

-- 7. Access. New objects start closed (VOID HUB revokes defaults); open exactly what is needed.
revoke all on website_products, website_certificates, website_enquiries from public, anon, authenticated, service_role;
revoke all on function website_catalogue(uuid) from public, anon, authenticated, service_role;
revoke all on function submit_website_enquiry(uuid, jsonb) from public, anon, authenticated, service_role;

grant usage on schema public to anon;
grant execute on function website_catalogue(uuid) to anon, authenticated, service_role;
grant execute on function submit_website_enquiry(uuid, jsonb) to anon;

grant select, insert, update, delete on website_products, website_certificates to authenticated;
grant select, update on website_enquiries to authenticated;
grant select, insert, update, delete on website_products, website_certificates, website_enquiries to service_role;

-- 8. Optional: refresh the website straight after a save (needs the pg_net extension).
-- Replace the address and secret, or keep them in Supabase Vault.
--
-- create extension if not exists pg_net;
-- create function notify_website() returns trigger language plpgsql security definer set search_path = '' as $$
-- begin
--   perform net.http_post(
--     url := 'https://www.your-site.com/api/revalidate',
--     headers := jsonb_build_object('Authorization', 'Bearer ' || 'YOUR_REVALIDATE_SECRET')
--   );
--   return null;
-- end $$;
-- create trigger website_refresh after insert or update or delete on website_products
--   for each statement execute function notify_website();
-- create trigger website_refresh after insert or update or delete on website_certificates
--   for each statement execute function notify_website();
-- create trigger website_refresh after insert or update or delete on products
--   for each statement execute function notify_website();
-- create trigger website_refresh after insert or update or delete on price_tiers
--   for each statement execute function notify_website();
