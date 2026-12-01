import { supabase, supabaseReady, type Article } from "./supabase";
import { melbourneDate } from "./sections";

export type Book = {
  title: string;
  author: string;
  publisher: string;
  hook: string;
};

/**
 * Real philosophy and sociology titles published 2025-2026, verified against
 * publisher listings rather than recalled from memory — recent-release facts
 * are exactly the kind of thing a model confidently gets wrong. A multiple of
 * 3 so booksForWeek() completes a full cycle with no repeat before wrapping.
 */
export const BOOK_ROSTER: Book[] = [
  {
    title: "Open Socrates",
    author: "Agnes Callard",
    publisher: "W. W. Norton",
    hook: "A philosopher argues Socratic self-examination is a method for actually living, not an academic exercise — on love, death and politics.",
  },
  {
    title: "Why Plato Matters Now",
    author: "Angie Hobbs",
    publisher: "Bloomsbury Continuum",
    hook: "A Plato scholar makes the case that his political philosophy is a working guide to public life today, not a museum piece.",
  },
  {
    title: "The Social Genome",
    author: "Dalton Conley",
    publisher: "W. W. Norton",
    hook: "A sociologist walks through what the sociogenomics revolution actually shows about nature and nurture — and what it does not.",
  },
  {
    title: "Moral Ambition",
    author: "Rutger Bregman",
    publisher: "Little, Brown",
    hook: "Bregman's pitch for redirecting talent out of prestige careers and into problems that actually matter.",
  },
  {
    title: "Death in a Shallow Pond",
    author: "David Edmonds",
    publisher: "Princeton University Press",
    hook: "A biography of Peter Singer's drowning-child argument and the strangers-in-need debate it set off, still unresolved today.",
  },
  {
    title: "We Belong Here",
    author: "Shani Evans",
    publisher: "University of Chicago Press",
    hook: "A study of Black residents navigating gentrification and claiming a sense of place in neighbourhoods built to exclude them.",
  },
  {
    title: "Burdens of Belonging",
    author: "Jessica Vasquez-Tokos",
    publisher: "NYU Press",
    hook: "Race scholarship on how belonging in an unequal nation is unevenly distributed, and who carries the cost of it.",
  },
  {
    title: "Listeners Like Who?",
    author: "Laura Garbes",
    publisher: "Princeton University Press",
    hook: "An inside look at exclusion and resistance inside American public radio, from people trying to change who the industry is built for.",
  },
  {
    title: "Iris Murdoch's Moral Philosophy",
    author: "Cathy Mason",
    publisher: "Oxford University Press",
    hook: "The first sustained look at the metaethical commitments under Iris Murdoch's ethics — what she meant by the real, the true and the good.",
  },
];

const ROSTER_GROUP_SIZE = 3;
const WEEK_MS = 7 * 86_400_000;
// Any Monday works as the rotation's zero point; 1 Jan 2024 happens to be one.
const EPOCH_MONDAY_MS = Date.parse("2024-01-01T00:00:00Z");

/** The Monday (UTC date-only) of the week containing this Melbourne date. */
export function mondayOf(melbourneDateStr: string): string {
  const d = new Date(`${melbourneDateStr}T00:00:00Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d.toISOString().split("T")[0];
}

function weekIndex(weekStart: string): number {
  return Math.floor((Date.parse(`${weekStart}T00:00:00Z`) - EPOCH_MONDAY_MS) / WEEK_MS);
}

/** The 3 books live for a given week, deterministic so a re-run is stable. */
export function booksForWeek(weekStart: string): Book[] {
  const groups = Math.floor(BOOK_ROSTER.length / ROSTER_GROUP_SIZE);
  const g = ((weekIndex(weekStart) % groups) + groups) % groups;
  return BOOK_ROSTER.slice(g * ROSTER_GROUP_SIZE, g * ROSTER_GROUP_SIZE + ROSTER_GROUP_SIZE);
}

/**
 * Writes this week's 3 books to Supabase. Upserts on (week_start, title) so
 * re-running the same week (a retried cron, a redeploy) is a no-op rather
 * than a duplicate row.
 */
export async function refreshWeeklyBooks(): Promise<string> {
  const weekStart = mondayOf(melbourneDate());
  if (!supabaseReady) return weekStart;

  const books = booksForWeek(weekStart);
  const { error } = await supabase
    .from("philosophy_books")
    .upsert(
      books.map((b) => ({ ...b, week_start: weekStart })),
      { onConflict: "week_start,title", ignoreDuplicates: true }
    );

  if (error) {
    throw new Error(`[philosophy-books] upsert failed: ${error.message}`);
  }
  return weekStart;
}

/**
 * The most recent week's 3 books, shaped as cards for items 5-7 of the
 * PHILOSOPHY tab: "📚 BOOK" kicker, "Title — Author (Publisher)" headline, hook
 * as the summary, no image and no link.
 */
export async function getCurrentWeekBooks(): Promise<Article[]> {
  if (!supabaseReady) return [];

  const { data, error } = await supabase
    .from("philosophy_books")
    .select("title, author, publisher, hook, week_start, created_at")
    .lte("week_start", melbourneDate())
    .order("week_start", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(3);

  if (error) {
    console.warn(`[philosophy-books] read failed: ${error.message}`);
    return [];
  }
  if (!data || data.length === 0) return [];

  return data.map((b) => ({
    title: `${b.title} — ${b.author} (${b.publisher})`,
    summary: b.hook,
    source: "Book",
    tag: "📚 BOOK",
  }));
}
