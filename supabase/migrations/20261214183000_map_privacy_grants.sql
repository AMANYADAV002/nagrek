-- Map privacy grants. Run this in the Supabase SQL editor after
-- 20261204153000_maps_navigation.sql. The app does not apply it.
-- Does not change payments, subscriptions, or KYC tables.
-- Reversible: grant the previous privileges back, or drop the new checks.

do $$
begin
  if to_regclass('public.user_map_settings') is null then
    raise notice 'map tables are not present yet; run 20261204153000_maps_navigation.sql first';
    return;
  end if;

  revoke all on table public.user_map_settings, public.saved_places, public.trips, public.trip_points from public, anon;
  grant select, insert, update on table public.user_map_settings to authenticated;
  grant select, insert, update, delete on table public.saved_places to authenticated;
  grant select, insert, update, delete on table public.trips to authenticated;
  grant select, insert, delete on table public.trip_points to authenticated;

  if not exists (
    select 1 from pg_constraint
    where conname = 'trips_coordinates_in_range' and conrelid = 'public.trips'::regclass
  ) then
    alter table public.trips
      add constraint trips_coordinates_in_range check (
        origin_latitude between -90 and 90
        and destination_latitude between -90 and 90
        and origin_longitude between -180 and 180
        and destination_longitude between -180 and 180
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'trip_points_coordinates_in_range' and conrelid = 'public.trip_points'::regclass
  ) then
    alter table public.trip_points
      add constraint trip_points_coordinates_in_range check (
        latitude between -90 and 90
        and longitude between -180 and 180
        and accuracy >= 0
      );
  end if;
end $$;
