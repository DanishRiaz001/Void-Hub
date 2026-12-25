-- Rule 13: a signed-in person can record a certificate only when its file is really saved for that product.
create function guard_certificate() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.certificate_path is not null
     and (tg_op = 'INSERT' or new.certificate_path is distinct from old.certificate_path or new.id <> old.id)
     and not exists (
       select 1 from storage.objects
       where bucket_id = 'certificates' and name = new.certificate_path
         and starts_with(name, new.workspace_id::text || '/' || new.id::text || '/')
     ) then
    raise exception 'certificate_file_missing' using errcode = 'P0002';
  end if;
  return new;
end $$;
create trigger guard_certificate before insert or update on products
  for each row execute function guard_certificate();
revoke all on function guard_certificate() from public, anon, authenticated, service_role;
