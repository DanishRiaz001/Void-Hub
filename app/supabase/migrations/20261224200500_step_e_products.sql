-- Step E. Saves a product and its price levels together, or not at all. Row security still applies.
create function save_product(
  p_workspace uuid, p_product uuid, p_is_new boolean, p_details jsonb, p_levels jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  d record;
begin
  select * into d from jsonb_to_record(p_details) as x(
    name text, category text, description text, fabric text, sizes text[], minimum_order int,
    sample_price text, currency text, lead_time_days int, certificate_needed boolean,
    certificate_path text, photo_paths text[]
  );

  if d.certificate_path is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'certificates' and name = d.certificate_path
      and starts_with(name, p_workspace::text || '/' || p_product::text || '/')
  ) then
    raise exception 'certificate_file_missing' using errcode = 'P0002';
  end if;

  if p_is_new then
    insert into public.products (
      id, workspace_id, name, category, description, fabric, sizes, minimum_order, sample_price,
      currency, lead_time_days, certificate_needed, certificate_path, photo_paths
    ) values (
      p_product, p_workspace, d.name, d.category, d.description, d.fabric, d.sizes, d.minimum_order,
      d.sample_price::numeric, d.currency, d.lead_time_days, d.certificate_needed, d.certificate_path, d.photo_paths
    );
  else
    update public.products set
      name = d.name, category = d.category, description = d.description, fabric = d.fabric, sizes = d.sizes,
      minimum_order = d.minimum_order, sample_price = d.sample_price::numeric, currency = d.currency,
      lead_time_days = d.lead_time_days, certificate_needed = d.certificate_needed,
      certificate_path = d.certificate_path, photo_paths = d.photo_paths
    where id = p_product and workspace_id = p_workspace;
    if not found then
      raise exception 'product_not_found' using errcode = 'P0002';
    end if;
    delete from public.price_tiers where product_id = p_product;
  end if;

  insert into public.price_tiers (product_id, min_quantity, unit_price)
    select p_product, l.min_quantity, l.unit_price::numeric
    from jsonb_to_recordset(p_levels) as l(min_quantity int, unit_price text);
end $$;
revoke all on function save_product(uuid, uuid, boolean, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function save_product(uuid, uuid, boolean, jsonb, jsonb) to authenticated;
