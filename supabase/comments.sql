-- 在 Supabase 控制台 SQL Editor 中执行一次即可
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  post_path text not null check (char_length(post_path) between 1 and 300),
  name text not null default '匿名' check (char_length(name) between 1 and 20),
  content text not null check (char_length(content) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists comments_post_path_idx on public.comments (post_path, created_at desc);

alter table public.comments enable row level security;

-- 新版 Supabase 默认不向 API 开放新表，需要显式授权（只给读取和新增）
grant select, insert on public.comments to anon;

-- 匿名用户只能读取和新增，不能修改/删除（删除垃圾评论请在控制台操作）
drop policy if exists "anyone can read comments" on public.comments;
create policy "anyone can read comments" on public.comments
  for select to anon using (true);

drop policy if exists "anyone can add comments" on public.comments;
create policy "anyone can add comments" on public.comments
  for insert to anon with check (true);
