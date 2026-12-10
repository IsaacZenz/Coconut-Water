-- Rate My Coconut Water: live Feed
-- Run in Supabase AFTER 002-friends.sql: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again.
--
-- The Feed itself needs no new tables or rules: the existing read rules already let you
-- read your own ratings plus your accepted friends' ratings, and nobody else's.
--
-- This turns on Supabase Realtime for ratings and friendships, so the app hears about
-- changes as they happen. Realtime checks the same read rules for every listener, so a
-- new rating is only announced to its owner and their friends.
-- (Deletes are the exception: Supabase can't check rules on a deleted row, so it sends
-- just the deleted row's id to every listener. The id reveals nothing; the app ignores
-- ids it doesn't have.)
--
-- Only ADDS these two tables to the publication. Never use "alter publication ... set table",
-- which would remove other tables that already use Realtime in this project.

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ratings') then
    alter publication supabase_realtime add table public.ratings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'friendships') then
    alter publication supabase_realtime add table public.friendships;
  end if;
end $$;
