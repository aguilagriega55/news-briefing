import { NextRequest, NextResponse } from "next/server";
import { isWorldCupActive, melbourneDate } from "@/lib/sections";
import { refreshWeeklyBooks } from "@/lib/philosophy-books";

// Shared cron worker. Each /api/cron/<edition> route is a thin GET handler that
// calls run() with its hardcoded edition. (Four unique paths are required
// because Vercel keys cron jobs by path — four crons on one path collapse to a
// single job, so each edition gets its own route.)

export type Edition = "morning" | "midday" | "evening" | "midnight";

// Every section the cron pre-generates. A section missing from this list still
// works — it just generates on the first visitor's request instead of being
// warm — so this must track the tabs in SECTIONS (lib/sections.ts).
//
// ORDER IS EDITORIAL PRIORITY, not cosmetic. Cross-tab de-duplication claims a
// story for whichever tab generates first (lib/story-ledger.ts), and the
// editorial rules fix the precedence:
//   - "Top News must not duplicate any story already in Australia, Politics,
//     Finance, Economy, or Business" -> those five run before `latest`.
//   - "Australia: no story that appears in AU Politics" -> `auspol` before
//     `australia`.
// Hence the specific tabs claim first and Top News takes what is left, which
// is also the right outcome editorially: a story belongs in its specialist tab
// and Top News is the digest.
//
// The markdown briefs sit at the end because they do not participate in the
// ledger at all — they have no per-story URLs to claim.
const SECTION_IDS = [
  "auspol", "australia", "politics", "finance", "economy", "business",
  "opinion", "latest",
  "banking", "nfl", "worldcup", "sports",
  // Generated rather than RSS-backed, but it runs through /api/news like the
  // rest so it gets the same per-edition cache row.
  "riddles",
  // PHILOSOPHY's items 1-4 are RSS-backed like any other tab; items 5-7 are
  // books, handled separately below.
  "philosophy",
];

/**
 * True when it is Monday in Melbourne. Books rotate weekly rather than per
 * edition, so the refresh below only fires once a week despite the cron
 * running daily — gated in code rather than in a second cron schedule, the
 * same approach WORLDCUP_WINDOW uses for its lifecycle.
 */
function isMelbourneMonday(): boolean {
  const d = new Date(`${melbourneDate()}T00:00:00Z`);
  return d.getUTCDay() === 1;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// One hung feed must not eat the whole window. The route budget is 300s
// (`maxDuration` on each /api/cron/<edition> route) and the sections run
// sequentially, so an uncapped call can burn the remaining time and leave the
// tail sections ungenerated — silently, because the invocation is killed
// before it can report. SECTION_TIMEOUT_MS bounds each call; RUN_BUDGET_MS
// stops the loop early enough to still return a response naming what was
// skipped.
const SECTION_TIMEOUT_MS = 45_000;
const RUN_BUDGET_MS = 270_000;

// An aborted fetch surfaces either as the signal's reason (DOMException
// "TimeoutError") or wrapped in a TypeError with that reason as `cause`,
// depending on where undici gives up — check both.
function isTimeout(e: unknown): boolean {
  const names = [
    (e as { name?: string })?.name,
    (e as { cause?: { name?: string } })?.cause?.name,
  ];
  return names.some((n) => n === "TimeoutError" || n === "AbortError");
}

export async function run(request: NextRequest, edition: Edition) {
  // Auth: Vercel cron requests carry `Authorization: Bearer ${CRON_SECRET}`.
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL ||
    `https://${request.headers.get("host")}`;

  const results: Record<string, string> = {};

  // Books rotate weekly, on the morning edition's Monday run only.
  if (edition === "morning" && isMelbourneMonday()) {
    try {
      const weekStart = await refreshWeeklyBooks();
      results.philosophy_books = `ok (week of ${weekStart})`;
      console.log(`[cron] ✓ philosophy_books refreshed for week ${weekStart}`);
    } catch (e) {
      results.philosophy_books = `failed: ${e}`;
      console.error(`[cron] ✗ philosophy_books refresh failed: ${e}`);
    }
  }

  // Skip the worldcup section outside the tournament window (Melbourne date).
  const sectionIds = SECTION_IDS.filter(
    (id) => id !== "worldcup" || isWorldCupActive()
  );

  // Fetch all news sections sequentially with delay.
  const startedAt = Date.now();

  for (const [i, sectionId] of sectionIds.entries()) {
    const remaining = RUN_BUDGET_MS - (Date.now() - startedAt);
    if (remaining <= 0) {
      results[sectionId] = "skipped: run budget exhausted";
      console.warn(`[cron] ⏭ ${sectionId} skipped — run budget exhausted`);
      continue;
    }

    const timeoutMs = Math.min(SECTION_TIMEOUT_MS, remaining);

    try {
      const res = await fetch(`${baseUrl}/api/news`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sectionId, edition, bypassCache: true }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      results[sectionId] = res.ok ? "ok" : `error ${res.status}`;
      console.log(`[cron] ${res.ok ? "✓" : "✗"} ${sectionId} (${edition})`);
    } catch (e) {
      results[sectionId] = isTimeout(e)
        ? `timed out after ${timeoutMs}ms`
        : `failed: ${e}`;
      console.error(`[cron] ✗ ${sectionId}: ${results[sectionId]}`);
    }

    // No point pacing after the last section.
    if (i < sectionIds.length - 1) await sleep(2000);
  }

  return NextResponse.json({
    success: true,
    edition,
    timestamp: new Date().toISOString(),
    results,
  });
}
