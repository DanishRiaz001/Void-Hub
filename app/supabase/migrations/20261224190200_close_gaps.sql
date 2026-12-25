-- Links may only point to rows in the same workspace.
alter table companies add constraint companies_ws_id unique (workspace_id, id);
alter table contacts add constraint contacts_ws_id unique (workspace_id, id);
alter table products add constraint products_ws_id unique (workspace_id, id);
alter table searches add constraint searches_ws_id unique (workspace_id, id);
alter table contacts add constraint contacts_same_ws foreign key (workspace_id, company_id) references companies (workspace_id, id) on delete cascade;
alter table messages add constraint messages_contact_same_ws foreign key (workspace_id, contact_id) references contacts (workspace_id, id) on delete cascade;
alter table messages add constraint messages_product_same_ws foreign key (workspace_id, product_id) references products (workspace_id, id);
alter table replies add constraint replies_same_ws foreign key (workspace_id, contact_id) references contacts (workspace_id, id) on delete cascade;
alter table orders add constraint orders_company_same_ws foreign key (workspace_id, company_id) references companies (workspace_id, id);
alter table orders add constraint orders_product_same_ws foreign key (workspace_id, product_id) references products (workspace_id, id);
alter table activity add constraint activity_same_ws foreign key (workspace_id, company_id) references companies (workspace_id, id) on delete cascade;
alter table searches add constraint searches_product_same_ws foreign key (workspace_id, product_id) references products (workspace_id, id);
alter table companies add constraint companies_search_same_ws foreign key (workspace_id, search_id) references searches (workspace_id, id);
alter table companies add constraint companies_product_same_ws foreign key (workspace_id, offer_product_id) references products (workspace_id, id);

-- One spelling for addresses and countries.
alter table contacts add constraint contacts_email_clean check (email !~ '\s');
alter table suppressions add constraint suppressions_email_clean check (email !~ '\s');
alter table companies add constraint companies_country_code check (country ~ '^[A-Z]{2}$');
alter table country_rules add constraint country_rules_code check (country ~ '^[A-Z]{2}$');

alter table products add constraint risky_products_need_certificate check (category not in ('motorbike', 'medical') or certificate_needed);
alter table workspaces add constraint test_never_live check (not (is_test and send_mode = 'live'));

-- A stop is for good, and is_test is not a setting.
revoke update, delete on suppressions from authenticated;
-- Deleting a sent message would free its place, and the buyer could get it twice.
revoke delete on messages from authenticated;
revoke update on workspaces from authenticated;
grant update (name, sender_name, postal_address, send_mode, daily_cap) on workspaces to authenticated;

create function guard_message_steps() returns trigger language plpgsql set search_path = public as $$
declare v_person uuid := auth.uid();
begin
  if tg_op = 'UPDATE' then
    if old.status in ('sending', 'sent', 'needs_check') and (new.subject, new.body, new.contact_id, new.kind, new.step)
         is distinct from (old.subject, old.body, old.contact_id, old.kind, old.step) then
      raise exception 'this message has already left';
    end if;
    if new.status <> old.status and (
         old.status = 'sent'
         or (old.status = 'sending' and new.status not in ('sent', 'failed', 'needs_check'))
         or (old.status = 'needs_check' and new.status not in ('sent', 'failed'))
         or (new.status = 'sending' and old.status <> 'approved')) then
      raise exception 'a message cannot go from % to %', old.status, new.status;
    end if;
    if new.status = 'approved' and old.status = 'approved' and (new.contact_id, new.product_id, new.kind, new.step)
         is distinct from (old.contact_id, old.product_id, old.kind, old.step) then
      new.status := 'draft';
      new.approved_by := null; new.approved_at := null; new.approved_hash := null;
    end if;
  end if;

  if v_person is not null then
    if tg_op = 'INSERT' and (new.status not in ('draft', 'approved') or new.claimed_at is not null or new.sent_at is not null) then
      raise exception 'only the server records sending';
    end if;
    if tg_op = 'UPDATE' and (
         (new.status <> old.status and new.status in ('sending', 'sent', 'failed', 'needs_check')
            and not (old.status = 'needs_check' and new.status in ('sent', 'failed')))
         or (new.claimed_at, new.provider_id, new.thread_id) is distinct from (old.claimed_at, old.provider_id, old.thread_id)
         or (new.sent_at is distinct from old.sent_at and old.status <> 'needs_check')) then
      raise exception 'only the server records sending';
    end if;
  end if;

  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved' or new.approved_by is distinct from old.approved_by) then
    if v_person is not null and new.approved_by <> v_person then raise exception 'you can only approve as yourself'; end if;
    if not exists (select 1 from members where workspace_id = new.workspace_id and user_id = new.approved_by) then
      raise exception 'approval needs a member of this workspace';
    end if;
    if new.subject || ' ' || new.body ~ '\[[^]]+\]' then raise exception 'fill in the placeholders first'; end if;
    if (new.kind = 'reply') <> exists (select 1 from replies where contact_id = new.contact_id and label is distinct from 'auto_reply') then
      raise exception 'an answer needs a reply, and a follow-up needs none';
    end if;
  end if;
  return new;
end $$;
create trigger guard_message_steps before insert or update on messages
  for each row execute function guard_message_steps();

create function on_contact_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update messages set status = 'draft' where contact_id = new.id and status = 'approved';
  return new;
end $$;
create trigger on_contact_change after update on contacts
  for each row when (new.email is distinct from old.email or new.company_id <> old.company_id) execute function on_contact_change();

-- A stop holds even when the contact has no saved email.
create function on_stop_reply() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update companies set status = 'stopped'
    where workspace_id = new.workspace_id and id = (select company_id from contacts where id = new.contact_id);
  return new;
end $$;
create trigger on_stop_reply after insert or update of label on replies
  for each row when (new.label = 'stop') execute function on_stop_reply();

-- The daily count survives deleting a contact.
create table send_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  claimed_at timestamptz not null default now()
);
create index send_log_recent on send_log (workspace_id, claimed_at);
alter table send_log enable row level security;
grant select on send_log to service_role;
create function on_claim() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from send_log where workspace_id = new.workspace_id and claimed_at > now() - interval '24 hours')
     >= (select daily_cap from workspaces where id = new.workspace_id) then
    return null;
  end if;
  insert into send_log (workspace_id) values (new.workspace_id);
  return new;
end $$;
create trigger on_claim before update on messages
  for each row when (new.status = 'sending' and old.status = 'approved') execute function on_claim();
revoke all on function guard_message_steps(), on_contact_change(), on_stop_reply(), on_claim() from public, anon, authenticated, service_role;
