-- Steps P and S: what the Messages screen needs.

-- The fingerprint of the saved words. An approval names the words that the person saw.
alter table messages add column text_hash text not null generated always as (message_hash(subject, body)) stored;

-- One sentence about the reply, written when the reply is sorted.
alter table replies add column if not exists summary text;

-- A reply that says stop keeps that label, whoever changes it later.
create function keep_stop_label() returns trigger language plpgsql set search_path = '' as $$
begin
  new.label := 'stop';
  return new;
end $$;
create trigger keep_stop_label before update on replies
  for each row when (old.label = 'stop' and new.label is distinct from 'stop') execute function keep_stop_label();
revoke all on function keep_stop_label() from public, anon, authenticated, service_role;
