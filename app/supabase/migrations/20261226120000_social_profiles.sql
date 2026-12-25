-- Business pages on Instagram, Facebook and LinkedIn that a web search showed. The app never opens those pages.
create table social_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  search_id uuid not null,
  company_id uuid,
  network text not null check (network in ('instagram', 'facebook', 'linkedin')),
  profile_url text not null check (profile_url ~ '^https://www\.(instagram|facebook|linkedin)\.com/'),
  handle text not null,
  name text not null,
  about text not null default '',
  email text check (email = lower(email) and email !~ '\s'),
  phone text,
  website text check (website = lower(website) and website !~ '^(https?:|www\.)'),
  -- When the app searched for the website, so that a search is never spent twice on the same page.
  looked_up_at timestamptz,
  found_at timestamptz not null default now(),
  unique (workspace_id, profile_url),
  constraint social_profiles_search_same_ws foreign key (workspace_id, search_id)
    references searches (workspace_id, id) on delete cascade,
  constraint social_profiles_company_same_ws foreign key (workspace_id, company_id)
    references companies (workspace_id, id) on delete set null (company_id)
);
create index social_profiles_of_search on social_profiles (search_id);
create index social_profiles_of_company on social_profiles (company_id);

alter table social_profiles enable row level security;
create policy own_rows on social_profiles for select to authenticated using (is_member(workspace_id));
revoke all on social_profiles from public, anon, authenticated, service_role;
grant select on social_profiles to authenticated;
grant select, insert, update, delete on social_profiles to service_role;

-- Someone who said stop is never saved here, also when the stop came a moment ago.
create function refuse_stopped_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.suppressions where workspace_id = new.workspace_id and email = new.email) then
    return null;
  end if;
  return new;
end $$;
create trigger refuse_stopped_profile before insert or update of email on social_profiles
  for each row when (new.email is not null) execute function refuse_stopped_profile();

create function forget_stopped_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_profiles where workspace_id = new.workspace_id
    and (email = new.email or strpos(lower(about), new.email) > 0);
  return new;
end $$;
create trigger forget_stopped_profile after insert on suppressions
  for each row execute function forget_stopped_profile();

-- Safety rule 12: "Delete this contact" also removes the person from here.
create function forget_deleted_contact() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_phone text := right(regexp_replace(coalesce(old.phone, ''), '\D', '', 'g'), 9);
begin
  delete from public.social_profiles where workspace_id = old.workspace_id and (
    email = old.email
    or strpos(lower(about), old.email) > 0
    or rtrim(regexp_replace(lower(old.social_url), '^https?://([a-z-]+\.)?(instagram|facebook|linkedin)\.com', 'https://www.\2.com'), '/') = rtrim(profile_url, '/')
    or (length(v_phone) >= 7 and right(regexp_replace(phone, '\D', '', 'g'), 9) = v_phone));
  if length(old.full_name) > 1 then
    update public.social_profiles set about = replace(about, old.full_name, '(removed)')
      where workspace_id = old.workspace_id and strpos(about, old.full_name) > 0
        and (company_id = old.company_id or strpos(old.full_name, ' ') > 0);
  end if;
  return old;
end $$;
create trigger forget_deleted_contact after delete on contacts
  for each row execute function forget_deleted_contact();

revoke all on function refuse_stopped_profile(), forget_stopped_profile(), forget_deleted_contact()
  from public, anon, authenticated, service_role;
