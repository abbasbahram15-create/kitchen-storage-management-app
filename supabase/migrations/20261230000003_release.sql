-- The app's own code. The page on the owner's website and the Android app are only a small starter (site/ in the
-- project): it asks public_config which version is current and runs it from the public store "app". So a new version
-- reaches every device without anyone touching the website.
--
-- The store is closed. Files can be added only while a release is being made, and only to that release's folder,
-- whose name is a secret until it goes live. No file can be changed or removed after that. A release is started and
-- finished in the database itself: no function here can be called from outside.

insert into storage.buckets (id, name, public, file_size_limit) values ('app', 'app', true, 20 * 1024 * 1024);

create table app.release (
  id boolean primary key default true check (id), -- one at a time
  build integer not null,
  folder text not null,
  until timestamptz not null
);
alter table app.release enable row level security;
revoke all on app.release from public, anon, authenticated, service_role;

create function app.may_upload(p_bucket text, p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_bucket = 'app' and exists (select 1 from app.release r where now() < r.until and split_part(p_name, '/', 1) = r.folder)
$$;
revoke all on function app.may_upload(text, text) from public, anon, authenticated, service_role;
grant execute on function app.may_upload(text, text) to anon; -- for this rule only; the "app" schema itself stays shut
create policy "files of the release being made" on storage.objects for insert to anon with check (app.may_upload(bucket_id, name));

-- Opens the store for half an hour and says into which folder.
create function app.start_release(p_build int) returns text
language plpgsql set search_path = '' as $$
declare v text := p_build || '-' || replace(gen_random_uuid()::text, '-', '');
begin
  if p_build <= (select build from app.config) then raise exception 'Build % is not newer than the one in use', p_build; end if;
  delete from app.release where id;
  insert into app.release (build, folder, until) values (p_build, v, now() + interval '30 minutes');
  return v;
end $$;

-- Closes the store and makes everyone use the new version. The Android app itself seldom changes; when it does,
-- p_apk is its new number and p_apk_url its address.
create function app.finish_release(p_folder text, p_apk int default null, p_apk_url text default null) returns text
language plpgsql set search_path = '' as $$
declare v_build int;
begin
  if (select count(*) from storage.objects where bucket_id = 'app' and name in (p_folder || '/main.js', p_folder || '/main.css')) < 2 then
    raise exception 'The files of % are not there yet', p_folder;
  end if;
  if (p_apk is null) <> (p_apk_url is null) then raise exception 'Give both the number and the address of the Android app'; end if;
  delete from app.release where folder = p_folder returning build into v_build;
  if v_build is null then raise exception 'No release % is being made', p_folder; end if;
  update app.config set build = v_build, folder = p_folder, min_apk = coalesce(p_apk, min_apk), apk_url = coalesce(p_apk_url, apk_url) where id;
  return 'Build ' || v_build || ' is live';
end $$;
revoke all on function app.start_release(int), app.finish_release(text, int, text) from public, anon, authenticated, service_role;
