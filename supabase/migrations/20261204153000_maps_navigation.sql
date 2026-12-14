-- Maps: private saved places and opt-in journey history.
-- Run this in the Supabase SQL editor. The app does not apply it.
-- Coordinates stay on these private tables. They are not copied onto public profiles.

create table if not exists public.user_map_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  history_enabled boolean not null default false,
  retain_days integer not null default 90 check (retain_days between 7 and 3650),
  updated_at timestamptz not null default now()
);

create table if not exists public.saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  address text not null default '',
  category text not null default 'saved' check (char_length(category) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists saved_places_one_home on public.saved_places (user_id) where category = 'home';
create unique index if not exists saved_places_one_work on public.saved_places (user_id) where category = 'work';
create index if not exists saved_places_user_idx on public.saved_places (user_id, updated_at desc);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  origin_name text not null default '',
  destination_name text not null default '',
  origin_latitude double precision not null,
  origin_longitude double precision not null,
  destination_latitude double precision not null,
  destination_longitude double precision not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  total_distance_meters integer,
  duration_seconds integer,
  travel_mode text not null check (travel_mode in ('auto', 'pedestrian', 'bicycle', 'motorcycle')),
  route_geometry jsonb not null default '[]'::jsonb,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'discarded')),
  created_at timestamptz not null default now()
);

create index if not exists trips_user_started_idx on public.trips (user_id, started_at desc);

create table if not exists public.trip_points (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy double precision not null,
  recorded_at timestamptz not null
);

create index if not exists trip_points_trip_idx on public.trip_points (trip_id, recorded_at);

alter table public.user_map_settings enable row level security;
alter table public.saved_places enable row level security;
alter table public.trips enable row level security;
alter table public.trip_points enable row level security;

create policy "read your map settings" on public.user_map_settings
  for select to authenticated using (user_id = auth.uid());
create policy "insert your map settings" on public.user_map_settings
  for insert to authenticated with check (user_id = auth.uid());
create policy "update your map settings" on public.user_map_settings
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "read your saved places" on public.saved_places
  for select to authenticated using (user_id = auth.uid());
create policy "insert your saved places" on public.saved_places
  for insert to authenticated with check (user_id = auth.uid());
create policy "update your saved places" on public.saved_places
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete your saved places" on public.saved_places
  for delete to authenticated using (user_id = auth.uid());

create policy "read your trips" on public.trips
  for select to authenticated using (user_id = auth.uid());
create policy "insert your trips" on public.trips
  for insert to authenticated with check (user_id = auth.uid());
create policy "update your trips" on public.trips
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete your trips" on public.trips
  for delete to authenticated using (user_id = auth.uid());

create policy "read your trip points" on public.trip_points
  for select to authenticated using (
    exists (select 1 from public.trips where trips.id = trip_points.trip_id and trips.user_id = auth.uid())
  );
create policy "insert your trip points" on public.trip_points
  for insert to authenticated with check (
    exists (select 1 from public.trips where trips.id = trip_points.trip_id and trips.user_id = auth.uid())
  );
create policy "delete your trip points" on public.trip_points
  for delete to authenticated using (
    exists (select 1 from public.trips where trips.id = trip_points.trip_id and trips.user_id = auth.uid())
  );
