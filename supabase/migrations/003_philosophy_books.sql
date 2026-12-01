-- Book recommendations for the PHILOSOPHY tab (items 5-7). A separate table
-- from `briefings` because books rotate weekly, not per-edition: the same
-- three rows back every edition's cache row for the whole week, and only the
-- Monday-morning cron (see lib/philosophy-books.ts) writes a new batch.
create table if not exists philosophy_books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  publisher text not null,
  hook text not null,
  week_start date not null,
  created_at timestamptz not null default now()
);

-- Lets the weekly refresh upsert idempotently (same book re-selected for a
-- week it already ran for is a no-op, not a duplicate row).
create unique index if not exists philosophy_books_week_title
  on philosophy_books (week_start, title);

create index if not exists philosophy_books_week_lookup
  on philosophy_books (week_start);

-- Seed: 3 real philosophy/sociology books, verified against publisher
-- listings, for the current week. lib/philosophy-books.ts rotates a larger
-- roster of real titles into new week_start rows every Monday; this seed just
-- gives the tab something to show before the first cron run.
insert into philosophy_books (title, author, publisher, hook, week_start)
values
  (
    'Open Socrates',
    'Agnes Callard',
    'W. W. Norton',
    'A philosopher argues Socratic self-examination is a method for actually living, not an academic exercise — on love, death and politics.',
    date_trunc('week', current_date)::date
  ),
  (
    'Why Plato Matters Now',
    'Angie Hobbs',
    'Bloomsbury Continuum',
    'A Plato scholar makes the case that his political philosophy is a working guide to public life today, not a museum piece.',
    date_trunc('week', current_date)::date
  ),
  (
    'The Social Genome',
    'Dalton Conley',
    'W. W. Norton',
    'A sociologist walks through what the sociogenomics revolution actually shows about nature and nurture — and what it does not.',
    date_trunc('week', current_date)::date
  )
on conflict (week_start, title) do nothing;
