alter table public.listings add column extra_photo_count smallint not null default 0
  check (extra_photo_count between 0 and 3 and (has_photo or extra_photo_count = 0));

grant select (extra_photo_count), insert (extra_photo_count) on public.listings to authenticated;
grant select (extra_photo_count) on public.listings to anon;

alter policy marketplace_photos_read_published on storage.objects using (
  bucket_id = 'listing-photos' and exists (
    select 1 from public.listings
    where status = 'published' and photo_path = left(storage.objects.name, 36) || '.webp'
      and (storage.objects.name = photo_path
        or (extra_photo_count >= 1 and storage.objects.name = left(photo_path, 36) || '-2.webp')
        or (extra_photo_count >= 2 and storage.objects.name = left(photo_path, 36) || '-3.webp')
        or (extra_photo_count >= 3 and storage.objects.name = left(photo_path, 36) || '-4.webp'))
  )
);

alter policy marketplace_photos_insert_own on storage.objects with check (
  bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(-[234])?[.]webp$'
  and not exists (select 1 from public.listings where photo_path = left(storage.objects.name, 36) || '.webp'
    and status = 'published')
);
alter policy marketplace_photos_update_unpublished on storage.objects
  using (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and not exists (select 1 from public.listings where photo_path = left(storage.objects.name, 36) || '.webp'
      and status = 'published')
  )
  with check (
    bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(-[234])?[.]webp$'
    and not exists (select 1 from public.listings where photo_path = left(storage.objects.name, 36) || '.webp'
      and status = 'published')
  );
alter policy marketplace_photos_delete_unpublished on storage.objects using (
  bucket_id = 'listing-photos' and owner_id = (select auth.uid()::text)
  and not exists (select 1 from public.listings where photo_path = left(storage.objects.name, 36) || '.webp'
    and status = 'published')
);

create function public.publish_listing_with_gallery(
  listing_id uuid, listing_title text, listing_description text, listing_condition text,
  listing_pickup_area text, listing_price bigint, listing_lore text, listing_photo_count integer,
  seller_minimum bigint, seller_instructions text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  submitting_owner uuid := (select auth.uid());
begin
  if submitting_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if seller_minimum > listing_price or listing_photo_count is null or listing_photo_count not between 0 and 4 then
    raise exception 'Invalid seller minimum or photo count' using errcode = '23514';
  end if;
  if (select count(*) from storage.objects
      where bucket_id = 'listing-photos' and owner_id = submitting_owner::text
        and name in (select listing_id::text || case when photo_number = 1 then '' else '-' || photo_number::text end || '.webp'
          from generate_series(1, listing_photo_count) as images(photo_number))) <> listing_photo_count then
    raise exception 'A listing photo is unavailable' using errcode = '42501';
  end if;

  insert into public.listings (id, owner_id, title, description, condition, pickup_area, asking_price_tinybar, lore, has_photo, extra_photo_count)
  values (listing_id, submitting_owner, listing_title, listing_description, listing_condition,
          listing_pickup_area, listing_price, listing_lore, listing_photo_count > 0, greatest(0, listing_photo_count - 1))
  on conflict (id) do nothing;

  if found then
    insert into public.listing_seller_details (listing_id, owner_id, minimum_price_tinybar, instructions)
    values (listing_id, submitting_owner, seller_minimum, seller_instructions);
  elsif not exists (
    select 1 from public.listing_seller_details as details
    where details.listing_id = publish_listing_with_gallery.listing_id and details.owner_id = submitting_owner
  ) then
    raise exception 'Listing already exists' using errcode = '23505';
  end if;

  return listing_id;
end;
$$;

revoke all on function public.publish_listing_with_gallery(uuid, text, text, text, text, bigint, text, integer, bigint, text)
  from public, anon, authenticated;
grant execute on function public.publish_listing_with_gallery(uuid, text, text, text, text, bigint, text, integer, bigint, text)
  to authenticated;

create or replace function public.publish_listing(
  listing_id uuid, listing_title text, listing_description text, listing_condition text,
  listing_pickup_area text, listing_price bigint, listing_lore text, listing_has_photo boolean,
  seller_minimum bigint, seller_instructions text
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.publish_listing_with_gallery(listing_id, listing_title, listing_description, listing_condition,
    listing_pickup_area, listing_price, listing_lore, case when listing_has_photo then 1 else 0 end,
    seller_minimum, seller_instructions)
$$;
