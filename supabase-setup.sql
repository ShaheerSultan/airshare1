-- 1. Files table
create table if not exists files (
  id uuid default gen_random_uuid() primary key,
  storage_path text not null unique,
  original_name text not null,
  size bigint,
  mime_type text,
  download_url text,
  created_at timestamptz default now()
);

-- 2. Realtime (delete events need the full old row)
alter publication supabase_realtime add table files;
alter table files replica identity full;

-- 3. Row Level Security: public access (demo only)
alter table files enable row level security;

create policy "Allow public read" on files for select using (true);
create policy "Allow public insert" on files for insert with check (true);
create policy "Allow public delete" on files for delete using (true);

-- 4. Public storage bucket named "uploads"
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do nothing;

create policy "Public read uploads" on storage.objects
  for select using (bucket_id = 'uploads');
create policy "Public upload to uploads" on storage.objects
  for insert with check (bucket_id = 'uploads');
create policy "Public delete from uploads" on storage.objects
  for delete using (bucket_id = 'uploads');