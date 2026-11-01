import { supabase, supabaseReady, type Edition } from "./supabase";
import type { RawArticle } from "./rss-fetcher";

/**
 * Cross-tab de-duplication.
 *
 * The editorial rule is that one story appears in exactly one tab. It used to
 * live only in the section prompts ("No story may duplicate a story covered in
 * another tab"), which cannot work: every tab is a separate Haiku call that
 * never sees the other tabs' output, so the model was being asked to honour a
 * constraint it had no information about.
 *
 * This enforces it deterministically instead. Each generated section already
 * persists its articles to `briefings`, so the stories claimed so far in an
 * edition are derivable from that table — no new schema. A section reads the
 * claims made by the sections ahead of it and drops those stories from its raw
 * pool BEFORE summarising, so the model simply never sees them.
 *
 * Priority is therefore generation order, which is why the cron's SECTION_IDS
 * is ordered deliberately (see app/api/cron/_shared.ts).
 */

/** Sections whose stories are URL-addressable, so they can claim and be claimed. */
const LEDGER_SECTIONS = new Set([
  "latest", "australia", "auspol", "politics",
  "opinion", "finance", "economy", "business",
]);

export const participatesInLedger = (sectionId: string): boolean =>
  LEDGER_SECTIONS.has(sectionId);

/**
 * Canonical form of a story URL. Tracking parameters and trailing slashes vary
 * between the feeds that carry the same article, so comparing raw hrefs misses
 * duplicates that are plainly the same page.
 */
export function urlKey(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path.toLowerCase()}`;
  } catch {
    return null;
  }
}

/**
 * Canonical form of a headline, for syndicated copies that run the same story
 * under different URLs (an AAP wire picked up by three outlets). Punctuation
 * and case are stripped; the remaining words must match exactly, which is
 * deliberately strict — a looser rule starts eating distinct stories that
 * merely share a subject.
 */
export function titleKey(raw?: string | null): string | null {
  if (!raw) return null;
  const k = raw
    .toLowerCase()
    .replace(/[‘’“”]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return k.length >= 12 ? k : null;
}

export type Claims = { urls: Set<string>; titles: Set<string> };

export const noClaims = (): Claims => ({ urls: new Set(), titles: new Set() });

/**
 * Stories already claimed by OTHER sections in this edition of today's brief.
 *
 * Scoped to today and to the same 5-hour window `getCachedBriefing` uses, so
 * the ledger expires exactly when the cached rows it is derived from do. A
 * section never reads its own claims: regenerating a tab must not blank it out
 * by treating its own previous run as a competitor.
 */
export async function getEditionClaims(
  edition: Edition,
  sectionId: string
): Promise<Claims> {
  if (!supabaseReady || !participatesInLedger(sectionId)) return noClaims();
  try {
    const today = new Date().toISOString().split("T")[0];
    const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("briefings")
      .select("section_id, articles")
      .eq("edition", edition)
      .eq("date", today)
      .gte("fetched_at", fiveHoursAgo)
      .neq("section_id", sectionId);

    if (error || !data) return noClaims();

    const claims = noClaims();
    for (const row of data as { section_id: string; articles: unknown }[]) {
      if (!participatesInLedger(row.section_id)) continue;
      if (!Array.isArray(row.articles)) continue;
      for (const a of row.articles as { url?: string; title?: string }[]) {
        const u = urlKey(a?.url);
        if (u) claims.urls.add(u);
        const t = titleKey(a?.title);
        if (t) claims.titles.add(t);
      }
    }
    return claims;
  } catch (err) {
    // A ledger read failure must not fail the tab — worst case is a duplicate.
    console.warn(
      `[ledger] Read failed for ${sectionId}/${edition}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return noClaims();
  }
}

/** Raw articles minus anything another tab has already claimed. */
export function dropClaimed(
  articles: readonly RawArticle[],
  claims: Claims
): RawArticle[] {
  if (claims.urls.size === 0 && claims.titles.size === 0) return [...articles];
  return articles.filter((a) => {
    const u = urlKey(a.link);
    if (u && claims.urls.has(u)) return false;
    const t = titleKey(a.title);
    if (t && claims.titles.has(t)) return false;
    return true;
  });
}
