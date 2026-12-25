-- Same access on every project, whether or not it was created with automatic API grants.
revoke all on all tables in schema public from public, anon, authenticated, service_role;
revoke all on all sequences in schema public from public, anon, authenticated, service_role;
revoke all on all functions in schema public from public, anon, authenticated, service_role;

-- New tables, sequences and functions stay closed until a migration opens them.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;

grant usage on schema public to authenticated, service_role;

-- Signed-in people: exactly the actions that have a row policy.
grant select, insert, update, delete on
  products, price_tiers, searches, companies, contacts, suppressions, messages, replies, orders
  to authenticated;
grant select, update on workspaces to authenticated;
grant select on members, country_rules, jobs, activity to authenticated;
grant execute on function is_member(uuid), message_hash(text, text) to authenticated;

-- Server code.
grant select, insert, update, delete on
  workspaces, members, products, price_tiers, searches, companies, contacts, country_rules,
  suppressions, messages, replies, orders, jobs, activity
  to service_role;
grant usage, select on sequence jobs_id_seq, activity_id_seq to service_role;
grant execute on function claim_next_message(uuid), message_hash(text, text) to service_role;

-- Private files. The first folder of every path is the workspace id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-photos', 'product-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('certificates', 'certificates', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy workspace_files on storage.objects for all to authenticated
  using (
    bucket_id in ('product-photos', 'certificates')
    and (storage.foldername(name))[1] in (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid()))
  )
  with check (
    bucket_id in ('product-photos', 'certificates')
    and (storage.foldername(name))[1] in (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid()))
  );
