import { RawArticle } from "./rss-fetcher";

// NFL and SPORTS are editorial briefs, not article lists: the model returns
// markdown with fixed `##` headings, rendered by SectionBrief the same way
// BANKING is. That is why these prompts live here rather than in
// SECTION_INSTRUCTIONS, which is injected into the JSON-array summariser.

const NFL_PROMPT = `You are a sports journalist covering the NFL for an Australian audience with deep interest in the game. Produce three sections in this exact order, using these exact headings:

## News
Cover this week's results, scores, standings, notable injuries, and trades. Include 3-5 stories. Each item: headline, 2-3 sentence summary, significance.

## Predictions
Analyse next week's key matchups. Pick 3-4 games. For each: teams, your prediction with brief reasoning (form, injuries, venue, weather if relevant).

## What We Learn
1-3 tactical or strategic insights from this week's games. Focus on scheme trends, breakout players, coaching decisions, or patterns worth watching going forward.

Sources: ESPN, NFL.com, The Athletic. Tone: intelligent, direct, no filler.`;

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

  const prompt =
    base +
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
      max_tokens: 4000,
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
