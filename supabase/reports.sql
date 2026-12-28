-- Problem reports from AutoApply. Paste this into the Supabase SQL Editor once and press Run.
-- Signed-in people can leave a report. Only the administrator can read, settle or delete them.
create table if not exists public.autoapply_reports (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null default coalesce(auth.jwt() ->> 'email', ''),
  topic text not null check (char_length(topic) between 1 and 20),
  message text not null check (char_length(message) between 1 and 3000),
  context jsonb not null default '{}'::jsonb check (pg_column_size(context) < 4000),
  done boolean not null default false
);

alter table public.autoapply_reports enable row level security;
revoke all on public.autoapply_reports from anon, authenticated;
grant insert (topic, message, context) on public.autoapply_reports to authenticated;
grant select, delete on public.autoapply_reports to authenticated;
grant update (done) on public.autoapply_reports to authenticated;

drop policy if exists "people leave their own reports" on public.autoapply_reports;
create policy "people leave their own reports" on public.autoapply_reports
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "the administrator handles reports" on public.autoapply_reports;
create policy "the administrator handles reports" on public.autoapply_reports
  for select to authenticated using ((select auth.jwt() -> 'app_metadata' ->> 'autoapply_role') = 'admin');

drop policy if exists "the administrator settles reports" on public.autoapply_reports;
create policy "the administrator settles reports" on public.autoapply_reports
  for update to authenticated using ((select auth.jwt() -> 'app_metadata' ->> 'autoapply_role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'autoapply_role') = 'admin');

drop policy if exists "the administrator deletes reports" on public.autoapply_reports;
create policy "the administrator deletes reports" on public.autoapply_reports
  for delete to authenticated using ((select auth.jwt() -> 'app_metadata' ->> 'autoapply_role') = 'admin');
