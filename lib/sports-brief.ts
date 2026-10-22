import { RawArticle } from "./rss-fetcher";
import { fetchNflWeeks, formatWeek } from "./nfl-schedule";

// NFL and SPORTS are editorial briefs, not article lists: the model returns
// markdown with fixed `##` headings, rendered by SectionBrief the same way
// BANKING is. That is why these prompts live here rather than in
// SECTION_INSTRUCTIONS, which is injected into the JSON-array summariser.

const NFL_PROMPT = `You are a sports journalist covering the NFL for an Australian audience with deep interest in the game. Produce three sections in this exact order, using these exact headings:

## News
Cover the previous week in full. Start with a markdown table of EVERY game played that week, using the slate below:

MATCHUP | SCORE | NOTES

One row per game, no omissions, winner's score first in the NOTES where it helps. Follow the table with 3-5 story items on the week's results, standings, notable injuries and trades. Each item: headline, 2-3 sentence summary, significance.

## Predictions
Cover the following week in full. Start with a markdown table of EVERY scheduled game, using the slate below:

MATCHUP | DATE | PREDICTION

One row per game, no omissions, with a predicted winner for each. Then expand on the 3-4 most consequential matchups: form, injuries, venue, weather where relevant.

## What We Learn
Cover the previous week in full again, this time for what each result tells us. Start with a markdown table carrying EVERY game from that same slate:

MATCHUP | WHAT WE LEARN

One row per game, no omissions, same matchups and order as the News table. Each row is a tactical or strategic read — scheme trend, breakout player, coaching decision, injury consequence, something that changes how you see that team going forward. Not a repeat of the score, and not "they won because they played better".

Then close with 1-3 short paragraphs on the patterns that cut across those games and are worth watching from here.

Sources: ESPN, NFL.com, The Athletic. Tone: intelligent, direct, no filler.

GAME SLATES — these are the real fixtures and final scores. Use them verbatim
for every matchup, score and date. Never add a game, drop a game, or alter a
score; the tables must list exactly the games below. Your own analysis goes in
NOTES, PREDICTION and the prose — never in the factual columns.

{PREVIOUS_WEEK}

{FOLLOWING_WEEK}`;

const SPORTS_PROMPT = `You are a sports journalist covering five sports for an Australian family audience. Produce five subsections in this exact order, using these exact headings:

## F1
Race result (if race week) or upcoming race preview. Include current championship standings (top 5 drivers and constructors).

## Football
Top international football fixtures and results. Cover World Cup qualifiers if active. Include key European league news (Premier League, La Liga, Serie A, Bundesliga). 2-4 stories.
Always include Pumas UNAM - men's and women's - plus Liga MX and the Mexico national team (El Tri). If there is no Pumas news in the feed today, give their most recent result or next fixture.

## AFL
Current season status (off-season, trade period, or finals). Key news, trade period moves, coaching changes, or pre-season developments. 2-3 items.

## Rugby
Super Rugby, Wallabies, and Rugby Championship updates. Include Test results or upcoming fixtures. 2-3 items.

## Cricket
Australian focus. Cover Tests, Big Bash League, Sheffield Shield, and national team news. 2-4 items. Sources: cricket.com.au, Fox Sports Australia, ESPNcricinfo.

Sources for all sections: ESPN, BBC Sport, Fox Sports Australia. Tone: clear, fact-first, Australian context where relevant.`;

// House rules every generated section in this app follows. Appended rather
// than woven into the prompts above so the editorial briefs stay verbatim and
// easy to diff against what was asked for.
const HOUSE_RULES = `
EDITORIAL RULES
- Use only the articles supplied below. If a sport is thin in today's feed,
  cover what is actually there and say the round or series is quiet - never
  invent results, scores, standings or injuries.
- Never reproduce article text verbatim. Paraphrase. At most one short quote
  per article, under 15 words.
- Name specific teams, drivers and players. Quote scores and standings exactly
  as reported.
- Australian English spelling (organise, colour, centre, defence).
- No emoji.
- Use the exact headings given above, in the given order, and write nothing
  before the first heading.

INPUT
Articles for this edition are below. Today's date is {DATE}. The edition is
{EDITION} (morning / midday / evening / midnight).

{RSS_ARTICLES}`;

const PROMPTS: Record<string, string> = {
  nfl: NFL_PROMPT,
  sports: SPORTS_PROMPT,
};

/** Section ids that render as a markdown brief rather than an article list. */
export const BRIEF_SECTIONS = Object.keys(PROMPTS);

export const isBriefSection = (sectionId: string): boolean =>
  sectionId in PROMPTS;

export async function generateSportsBrief(
  sectionId: string,
  rawArticles: RawArticle[],
  edition: string
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

  const base = PROMPTS[sectionId];
  if (!base) throw new Error(`No brief prompt for section "${sectionId}"`);

  // SPORTS spans five sports, so it needs a wider slice of the feed than a
  // single-sport brief before the model starts losing whole subsections.
  const limit = sectionId === "sports" ? 45 : 30;
  const articleList = rawArticles
    .slice(0, limit)
    .map(
      (a, i) =>
        `[${i + 1}] SOURCE: ${a.source}\nTITLE: ${a.title}\nSUMMARY: ${a.summary.slice(0, 400)}\nURL: ${a.link}\nDATE: ${a.pubDate}`
    )
    .join("\n\n");

  const today = new Date().toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Australia/Melbourne",
  });

  // NFL covers whole slates, which RSS headlines cannot supply — the real
  // fixtures and scores come from ESPN. A slate outage degrades that section
  // to "unavailable" rather than failing or inventing games.
  let withSlates = base;
  if (sectionId === "nfl") {
    let previous = "Previous week: unavailable this edition — say so rather than listing games.";
    let following = "Following week: unavailable this edition — say so rather than listing games.";
    try {
      const weeks = await fetchNflWeeks();
      previous = formatWeek("PREVIOUS WEEK", weeks.previous);
      following = formatWeek("FOLLOWING WEEK", weeks.following);
    } catch (err) {
      console.warn(
        `[nfl] Slate unavailable: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    withSlates = base
      .replace("{PREVIOUS_WEEK}", previous)
      .replace("{FOLLOWING_WEEK}", following);
  }

  const prompt =
    withSlates +
    "\n" +
    HOUSE_RULES.replace("{DATE}", today)
      .replace("{EDITION}", edition)
      .replace("{RSS_ARTICLES}", articleList);

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      // NFL now prints three full 14-game tables — results, predictions and
      // per-game takeaways — before any prose.
      max_tokens: sectionId === "nfl" ? 8000 : 4000,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Haiku API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const text: string = data.content?.[0]?.text ?? "";
  return text.trim();
}
