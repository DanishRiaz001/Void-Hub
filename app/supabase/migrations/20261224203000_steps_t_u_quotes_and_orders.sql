-- Steps T and U: quote terms, samples, quality photos, and a guard for changes made by signed-in people.
alter table orders
  add column version int not null default 1,
  add column payment_terms text check (length(payment_terms) <= 500),
  add column valid_until date,
  add column quoted_product_name text,
  add column sample_courier text,
  add column sample_tracking_number text,
  add column sample_due_date date,
  add column sample_sent_at timestamptz,
  add column sample_accepted_at timestamptz,
  add column sample_skipped_at timestamptz,
  add column quality_photo_paths text[] not null default '{}';

-- Error code VH001 marks a message that is written for the owner and may be shown as it is.
create function guard_order() returns trigger language plpgsql set search_path = public as $$
declare
  p products;
  v_reopen boolean;
begin
  new.version := case when tg_op = 'INSERT' then 1 else old.version + 1 end;
  if current_user <> 'authenticated' then return new; end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
    new.stage := 'quote';
    new.quote_approved_at := null; new.quoted_product_name := null; new.quality_photo_paths := '{}';
    new.sample_sent_at := null; new.sample_accepted_at := null; new.sample_skipped_at := null;
    new.deposit_received_at := null; new.quality_approved_at := null; new.balance_received_at := null;
  elsif (new.id, new.workspace_id, new.company_id) is distinct from (old.id, old.workspace_id, old.company_id) then
    raise exception 'An order cannot move to another buyer. Make a new quote.' using errcode = 'VH001';
  end if;

  if new.product_id is not null
     and (tg_op = 'INSERT' or new.product_id is distinct from old.product_id
          or (old.quote_approved_at is null and new.quote_approved_at is not null)) then
    select * into p from products where id = new.product_id and workspace_id = new.workspace_id;
    if p.certificate_needed and p.certificate_path is null then
      raise exception 'This product needs a certificate first. Upload it in Products.' using errcode = 'VH001';
    end if;
  end if;
  if tg_op = 'INSERT' then return new; end if;

  new.created_at := old.created_at;

  -- The confirmation belongs to these exact terms. Changing one removes it.
  v_reopen := old.quote_approved_at is not null and (
    new.quote_approved_at is null
    or (new.stage = 'quote' and old.stage <> 'quote')
    or (new.product_id, new.quantity, new.unit_price, new.currency, new.delivery_date, new.payment_terms, new.valid_until)
       is distinct from
       (old.product_id, old.quantity, old.unit_price, old.currency, old.delivery_date, old.payment_terms, old.valid_until));
  if v_reopen then
    if old.deposit_received_at is not null then
      raise exception 'The deposit is in, so this quote can no longer change.' using errcode = 'VH001';
    end if;
    new.stage := 'quote'; new.quote_approved_at := null; new.quoted_product_name := null;
  elsif old.quote_approved_at is null and new.quote_approved_at is not null then
    if p.id is null then raise exception 'Choose a product first.' using errcode = 'VH001'; end if;
    if new.unit_price = 0 then raise exception 'Enter the real price. It cannot be 0.' using errcode = 'VH001'; end if;
    new.quote_approved_at := now(); new.quoted_product_name := p.name;
  else
    new.quote_approved_at := old.quote_approved_at; new.quoted_product_name := old.quoted_product_name;
  end if;

  if new.stage <> old.stage and not v_reopen
     and (old.stage, new.stage) not in (('quote','sample'), ('quote','deposit'), ('sample','deposit'),
                                        ('deposit','making'), ('making','shipped'), ('shipped','done')) then
    raise exception 'An order moves one step at a time.' using errcode = 'VH001';
  end if;

  if new.product_id is distinct from old.product_id then
    new.sample_courier := null; new.sample_tracking_number := null; new.sample_due_date := null;
    new.sample_sent_at := null; new.sample_accepted_at := null; new.sample_skipped_at := null;
  else
    if old.sample_sent_at is not null then new.sample_sent_at := old.sample_sent_at;
    elsif new.sample_sent_at is not null then
      if old.stage <> 'sample' or coalesce(btrim(new.sample_courier), '') = '' then
        raise exception 'Enter the courier for the sample.' using errcode = 'VH001';
      end if;
      new.sample_sent_at := now();
    end if;
    if old.sample_accepted_at is not null then new.sample_accepted_at := old.sample_accepted_at;
    elsif new.sample_accepted_at is not null then
      if old.stage <> 'sample' or old.sample_sent_at is null then
        raise exception 'Send the sample before you mark it as accepted.' using errcode = 'VH001';
      end if;
      new.sample_accepted_at := now();
    end if;
    if old.sample_skipped_at is not null then new.sample_skipped_at := old.sample_skipped_at;
    elsif new.sample_skipped_at is not null then
      if old.stage not in ('quote', 'sample') then
        raise exception 'The sample step is already over.' using errcode = 'VH001';
      end if;
      new.sample_skipped_at := now();
    end if;
  end if;
  if new.stage = 'deposit' and old.stage <> 'deposit'
     and new.sample_accepted_at is null and new.sample_skipped_at is null then
    raise exception 'The buyer must accept the sample first, or you must choose to skip it.' using errcode = 'VH001';
  end if;

  if old.deposit_received_at is not null then new.deposit_received_at := old.deposit_received_at;
  elsif new.deposit_received_at is not null then
    if old.stage <> 'deposit' or v_reopen then
      raise exception 'The order is not at the deposit step.' using errcode = 'VH001';
    end if;
    new.deposit_received_at := now();
  end if;

  -- The approval belongs to the photos that were seen. Adding or removing one removes it.
  if new.quality_photo_paths is distinct from old.quality_photo_paths then
    if old.stage <> 'making' or new.stage <> 'making' then
      raise exception 'Photos can change only while the order is being made.' using errcode = 'VH001';
    end if;
    if exists (select 1 from unnest(new.quality_photo_paths) as path
               where path is null or not starts_with(path, old.workspace_id::text || '/' || old.id::text || '/')) then
      raise exception 'This photo belongs to another order.' using errcode = 'VH001';
    end if;
    new.quality_approved_at := null;
  elsif old.quality_approved_at is not null and new.quality_approved_at is not null then
    new.quality_approved_at := old.quality_approved_at;
  elsif new.quality_approved_at is not null then
    if old.stage <> 'making' then
      raise exception 'Photos are approved while the order is being made.' using errcode = 'VH001';
    end if;
    if cardinality(new.quality_photo_paths) = 0 then
      raise exception 'Add at least one quality photo first.' using errcode = 'VH001';
    end if;
    new.quality_approved_at := now();
  end if;

  if old.balance_received_at is not null then new.balance_received_at := old.balance_received_at;
  elsif new.balance_received_at is not null then
    if old.stage <> 'making' then
      raise exception 'The balance is marked while the order is being made.' using errcode = 'VH001';
    end if;
    new.balance_received_at := now();
  end if;

  if new.stage in ('shipped', 'done') and new.quality_approved_at is not null and new.balance_received_at is not null
     and (coalesce(btrim(new.courier), '') = '' or coalesce(btrim(new.tracking_number), '') = '') then
    raise exception 'Enter the courier and the tracking number.' using errcode = 'VH001';
  end if;
  return new;
end $$;
create trigger guard_order before insert or update on orders
  for each row execute function guard_order();
revoke all on function guard_order() from public, anon, authenticated, service_role;

-- Private photos. Path: workspace id / order id / file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('quality-photos', 'quality-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy quality_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'quality-photos'
    and (storage.foldername(name))[1] in (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid()))
  );
create policy quality_photos_add on storage.objects for insert to authenticated
  with check (
    bucket_id = 'quality-photos'
    and exists (
      select 1 from public.orders o
      where o.id::text = (storage.foldername(objects.name))[2]
        and o.workspace_id::text = (storage.foldername(objects.name))[1]
        and o.stage = 'making' and public.is_member(o.workspace_id)
    )
  );
-- A photo that an order still uses cannot be removed.
create policy quality_photos_remove on storage.objects for delete to authenticated
  using (
    bucket_id = 'quality-photos'
    and (storage.foldername(name))[1] in (select m.workspace_id::text from public.members m where m.user_id = (select auth.uid()))
    and not exists (
      select 1 from public.orders o
      where o.id::text = (storage.foldername(objects.name))[2] and objects.name = any(o.quality_photo_paths)
    )
  );
