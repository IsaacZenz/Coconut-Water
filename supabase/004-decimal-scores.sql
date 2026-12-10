-- Rate My Coconut Water: "Be Unnecessarily Specific" scores
-- Run in Supabase AFTER 003-feed.sql: SQL Editor -> New query -> paste all of this -> Run.
-- Safe to run again.
--
-- Scores can now have two decimal places (e.g. 5.79) instead of only whole numbers.
-- Existing whole-number scores are kept exactly as they are (7 becomes 7.00).
-- The top is still 10: 10.00 is the highest possible score.

alter table public.ratings alter column score type numeric(4,2) using score::numeric(4,2);
alter table public.ratings drop constraint if exists ratings_score_check;
alter table public.ratings add constraint ratings_score_check check (score between 1 and 10);
