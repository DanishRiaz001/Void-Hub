-- Step P. Remembers whether an email really went to the buyer or only to the test inbox.
alter table messages add column sent_mode text check (sent_mode in ('test', 'live'));
create function guard_sent_mode() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and (case when tg_op = 'INSERT' then new.sent_mode is not null
                                      else new.sent_mode is distinct from old.sent_mode end) then
    raise exception 'only the server records sending';
  end if;
  return new;
end $$;
create trigger guard_sent_mode before insert or update on messages
  for each row execute function guard_sent_mode();
revoke all on function guard_sent_mode() from public, anon, authenticated, service_role;
