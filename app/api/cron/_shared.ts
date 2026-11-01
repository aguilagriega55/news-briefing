import { NextRequest, NextResponse } from "next/server";
import { isWorldCupActive } from "@/lib/sections";

// Shared cron worker. Each /api/cron/<edition> route is a thin GET handler that
// calls run() with its hardcoded edition. (Four unique paths are required
// because Vercel keys cron jobs by path — four crons on one path collapse to a
// single job, so each edition gets its own route.)

export type Edition = "morning" | "midday" | "evening" | "midnight";

// Every section the cron pre-generates. A section missing from this list still
// works — it just generates on the first visitor's request instead of being
// warm — which is why `auspol` and `economy` are absent: they were added to
// SECTIONS without being registered here.
const SECTION_IDS = [
  "latest", "australia", "politics", "opinion", "finance",
  "business", "banking", "nfl", "worldcup", "sports",
  // Generated rather than RSS-backed, but it runs through /api/news like the
  // rest so it gets the same per-edition cache row.
  "riddles",
];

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
