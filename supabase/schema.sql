-- NEON DODGE leaderboard table for Supabase.
-- Run this once in the Supabase SQL Editor, then set VITE_SUPABASE_URL and
-- VITE_SUPABASE_ANON_KEY for the build.

create table if not exists public.scores (
  id bigint generated always as identity primary key,
  username text not null check (char_length(username) between 1 and 12),
  score integer not null check (score >= 0 and score <= 9999999),
  level smallint not null check (level between 1 and 6),
  created_at timestamptz not null default now()
);

alter table public.scores enable row level security;

-- The board is public: anyone can read it and add a score, nobody can edit or delete.
create policy "scores_read_all" on public.scores
  for select using (true);

create policy "scores_insert_all" on public.scores
  for insert with check (true);

create index if not exists scores_rank_idx on public.scores (score desc, created_at asc);
create index if not exists scores_day_idx on public.scores (created_at desc);
