import { RawArticle } from "./rss-fetcher";

const BANKING_PROMPT = `You are a senior banking analyst briefing a banking executive at ANZ in Melbourne. Your reader understands financial markets, follows the RBA closely, and works inside the Australian banking sector. Be direct, specific, and analytical. No filler.

## Australian Banks — Lead Story
Always lead with the single most significant Australian banking development in the last 24 hours. This includes: Big 4 earnings announcements, RBA decisions, APRA actions, staff restructures, major executive changes, M&A, technology investments, regulatory changes, or credit quality shifts.

If a Big 4 bank has announced layoffs, a restructure, or headcount changes, this is always the lead. Include: number of roles, timeline, stated rationale, restructuring charge, and any union or analyst response.

Never bury Australian news below global content.

## Big Four Pulse
A one-line status on each of the four banks today — any announcement, anything notable. One row per bank, all four always present. Format as a tight table:

BANK | KEY DEVELOPMENT

Do not add a price or day-move column, and do not quote a share price anywhere
in this section: live prices are shown in the tables above this brief, and a
second set generated here would disagree with them. Where a bank has no news
today, write "No announcement" rather than padding with market colour.

Valuation multiples (P/E, price-to-book, dividend yield) and broker price
targets may be cited ONLY if a retrieved article states them, and must carry
their basis and date inline — "trailing" or "one-year forward", plus the as-at
date. Never present a broker preview or analyst estimate as a live figure, and
never pair a multiple from one date with a price from another: a forward P/E
struck months ago against today's price reads as a bargain that does not
exist.

## Australian Angle
2-4 further Australian banking items beyond the lead. Coverage areas in priority order:
- RBA rate decisions, minutes, or governor commentary
- APRA capital or liquidity requirements
- Mortgage market: volumes, arrears, refinancing activity
- Deposit competition and term deposit rates
- Credit quality: provisioning, impairments, hardship data
- Fintech or neobank developments affecting the majors
- Any ANZ-specific news (always flag explicitly)

## Global Snapshot
4-6 global banking developments relevant to Australian banks. Format as a table:

ENTITY | DEVELOPMENT | IMPLICATION FOR AUSTRALIA

Focus on: US bank earnings (JPMorgan, Wells Fargo, Goldman), UK banks (Barclays, NatWest, HSBC), Asian banks (DBS, MUFG), credit markets, CDS spreads, AI and technology investments by global banks, central bank decisions (Fed, ECB, BoE).

## Industry Context
One analytical paragraph connecting the global developments to Australian bank exposures. Consider: syndicated loan books, capital markets operations, tech lending, NIM trends, AI-driven cost reduction, regulatory arbitrage. Write for a reader who will use this in a senior meeting.

## What to Watch
2-3 forward-looking items: upcoming results dates, RBA meeting calendar, APRA consultations, or developing stories to monitor.

Sources: AFR, Bloomberg, Reuters, RBA (rba.gov.au), APRA (apra.gov.au), ASX announcements.
Tone: senior executive briefing. Direct, specific, no corporate speak.

SOURCING RULES
- Everything comes from the articles below. Where you have no Australian
  article for a required section, say so in one line and move on — do not
  invent a restructure, a headcount, a provisioning figure or an APRA action.
- Never reproduce article text verbatim. Paraphrase. At most one short quote
  per article, under 15 words.
- Distinguish reported fact from analyst opinion: "Citi expects X" is not "X".
- Do not state a specific future date — an RBA Board date, a results date, an
  APRA consultation deadline — unless that date appears in the articles. Write
  "the next scheduled Board meeting" or "full-year results, expected November"
  instead. A confidently wrong date is the costliest error in this brief.
- Australian English spelling (organisation, realised, favour, provisioning).
- No emoji. Use the exact section headings given above, in that order, and
  write nothing before the first heading.

ARTICLES
Today's date is {DATE}. The edition is {EDITION} (morning / midday / evening / midnight).

{RSS_ARTICLES}`;

export async function generateBankingBrief(
  rawArticles: RawArticle[],
  edition: string
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

  // Six sections across Australian and global coverage need a wider slice than
  // a single-topic brief; 30 left the Australian feeds barely represented.
  const articleList = rawArticles
    .slice(0, 45)
    .map(
      (a, i) =>
        `[${i + 1}] SOURCE: ${a.source}${a.author ? `\nAUTHOR: ${a.author}` : ""}\nTITLE: ${a.title}\nSUMMARY: ${a.summary.slice(0, 400)}\nURL: ${a.link}\nDATE: ${a.pubDate}`
    )
    .join("\n\n");

  const today = new Date().toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Australia/Melbourne",
  });

  const prompt = BANKING_PROMPT
    .replace("{DATE}", today)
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
      // Six sections, two of them tables — 2000 truncated the brief mid-table.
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
