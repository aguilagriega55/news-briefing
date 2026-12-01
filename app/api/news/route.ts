import { NextRequest, NextResponse } from "next/server";
import { RSS_FEEDS } from "@/lib/rss-feeds";
import { fetchRSSFeeds, SECTION_MAX_AGE_DAYS } from "@/lib/rss-fetcher";
import { summariseWithHaiku } from "@/lib/haiku-summariser";
import { generateBankingBrief } from "@/lib/banking-brief";
import { generateSportsBrief, isBriefSection } from "@/lib/sports-brief";
import { SECTION_INSTRUCTIONS } from "@/lib/section-instructions";
import { generateRiddlesAndStories } from "@/lib/riddles-generator";
import { getCurrentWeekBooks } from "@/lib/philosophy-books";
import { Article, getCachedBriefing, saveBriefing } from "@/lib/supabase";
import { RIDDLES_SECTION_ID, STORY_COUNT } from "@/lib/sections";
import { dropClaimed, getEditionClaims } from "@/lib/story-ledger";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Does a cached row still match the shape this section renders?
 *
 * Sections change shape over time — SPORTS moved from an article list to a
 * markdown brief — and rows cached under the old shape survive in
 * `briefings` for up to five hours. Serving one makes the tab render
 * "Brief unavailable" until the next cron run. Treating a mismatched row as a
 * cache miss costs one regeneration and fixes the tab immediately.
 */
function cacheMatchesShape(
  sectionId: string,
  articles: Article[] | undefined
): boolean {
  if (!articles || articles.length === 0) return false;
  if (sectionId === RIDDLES_SECTION_ID) return Boolean(articles[0].riddles_payload);
  if (sectionId === "banking" || isBriefSection(sectionId)) {
    return Boolean(articles[0].markdown);
  }
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const { sectionId, edition, bypassCache } = await req.json();

    // RIDDLES & STORIES is generated rather than fetched, so it has no RSS
    // feeds — but it is still a real section.
    const isRiddles = sectionId === RIDDLES_SECTION_ID;
    if (!isRiddles && !RSS_FEEDS[sectionId as keyof typeof RSS_FEEDS]) {
      return NextResponse.json({ error: "Unknown section" }, { status: 400 });
    }

    // 1. Check cache (unless cron bypass) — shared by every section
    if (!bypassCache) {
      const cached = await getCachedBriefing(sectionId, edition);
      if (cached && !cacheMatchesShape(sectionId, cached.articles)) {
        console.log(
          `[news] Ignoring stale-shape cache for ${sectionId}/${edition} — regenerating`
        );
      } else if (cached) {
        return NextResponse.json({
          articles: cached.articles,
          fetched_at: cached.fetched_at,
          cached: true,
        });
      }
    }

    // 1a. Riddles short-circuits the RSS + summarise path: it generates its
    //     payload, saves it to the same `briefings` table, and returns.
    if (isRiddles) {
      console.log(`[news] Generating riddles & stories (${edition})...`);
      const payload = await generateRiddlesAndStories(edition);
      console.log(
        `[news] Generated ${payload.riddles.length} riddles, ${payload.stories.length} excerpts`
      );
      const articles = [
        {
          title: "",
          summary: "",
          source: "Riddles & Stories",
          riddles_payload: payload,
        },
      ];
      const fetched_at = new Date().toISOString();
      await saveBriefing(sectionId, edition, articles);
      return NextResponse.json({ articles, fetched_at, cached: false });
    }

    // 2. Fetch RSS feeds — presence already validated above
    const feeds = RSS_FEEDS[sectionId as keyof typeof RSS_FEEDS];
    console.log(`[news] Fetching RSS for ${sectionId}...`);
    const rawArticles = await fetchRSSFeeds(
      feeds,
      undefined,
      SECTION_MAX_AGE_DAYS[sectionId]
    );
    console.log(`[news] Got ${rawArticles.length} raw articles for ${sectionId}`);

    if (rawArticles.length === 0) {
      return NextResponse.json({ error: "No RSS articles fetched" }, { status: 502 });
    }

    // 2a. Cross-tab de-duplication. Stories already claimed by another tab in
    //     this edition are removed from the pool before the model sees them,
    //     so the one-story-one-tab rule is enforced rather than requested.
    const claims = await getEditionClaims(edition, sectionId);
    const articlePool = dropClaimed(rawArticles, claims);
    const dropped = rawArticles.length - articlePool.length;
    if (dropped > 0) {
      console.log(
        `[news] Dropped ${dropped} story/stories already claimed by another tab ` +
          `(${articlePool.length} left for ${sectionId})`
      );
    }

    // A pool thinner than the item count cannot fill the tab. Report it rather
    // than quietly shipping a short section — and never restore the duplicates
    // to pad it out.
    const needed = STORY_COUNT[sectionId] ?? 5;
    if (articlePool.length === 0) {
      return NextResponse.json(
        { error: "No unclaimed stories left for this section" },
        { status: 502 }
      );
    }
    if (articlePool.length < needed) {
      console.warn(
        `[news] ${sectionId} has only ${articlePool.length} unclaimed stories ` +
          `for ${needed} slots — tab will be short`
      );
    }

    // 3. Summarise — BANKING, NFL and SPORTS are editorial briefs returning
    //    markdown; every other section gets the JSON article-list summariser.
    let articles;
    if (sectionId === "banking") {
      console.log(`[news] Generating banking brief from ${Math.min(rawArticles.length, 45)} articles...`);
      const markdown = await generateBankingBrief(rawArticles, edition);
      articles = [{ markdown, title: "", summary: "", source: "Banking Brief" }];
    } else if (isBriefSection(sectionId)) {
      console.log(`[news] Generating ${sectionId} brief from ${rawArticles.length} articles...`);
      const markdown = await generateSportsBrief(sectionId, rawArticles, edition);
      articles = [
        {
          markdown,
          title: "",
          summary: "",
          source: sectionId === "nfl" ? "NFL Brief" : "Sports Brief",
        },
      ];
    } else {
      const count = needed;
      const instructions = SECTION_INSTRUCTIONS[sectionId] ?? "";
      console.log(`[news] Sending ${Math.min(articlePool.length, 30)} articles to Haiku...`);
      articles = await summariseWithHaiku(sectionId, articlePool, count, instructions);
      console.log(`[news] Haiku returned ${articles.length} curated articles`);

      // PHILOSOPHY items 5-7 are book recommendations, not RSS articles — they
      // come from a weekly Supabase rotation (lib/philosophy-books.ts), not
      // from Haiku, so they're appended after summarising rather than counted
      // in `needed`.
      if (sectionId === "philosophy") {
        const books = await getCurrentWeekBooks();
        if (books.length > 0) {
          articles = [...articles, ...books];
        } else {
          console.warn("[news] philosophy: no book recommendations available this week");
        }
      }
    }

    // 4. Save to cache
    const fetched_at = new Date().toISOString();
    await saveBriefing(sectionId, edition, articles);

    return NextResponse.json({ articles, fetched_at, cached: false });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[news] ERROR:", msg);
    return NextResponse.json({ error: "Failed to fetch news", detail: msg }, { status: 500 });
  }
}
