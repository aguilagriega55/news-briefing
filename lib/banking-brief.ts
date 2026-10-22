import { RawArticle } from "./rss-fetcher";
import { getBankMarketData } from "@/app/api/banking/market-data/route";

const BANKING_PROMPT = `You are a senior banking analyst briefing a banking executive at ANZ in Melbourne. Your reader understands financial markets, follows the RBA closely, and works inside the Australian banking sector. Be direct, specific, and analytical. No filler.

## Australian Banks — Lead Story
Always lead with the single most significant Australian banking development in the last 24 hours. This includes: Big 4 earnings announcements, RBA decisions, APRA actions, staff restructures, major executive changes, M&A, technology investments, regulatory changes, or credit quality shifts.

If a Big 4 bank has announced layoffs, a restructure, or headcount changes, this is always the lead. Include: number of roles, timeline, stated rationale, restructuring charge, and any union or analyst response.

Never bury Australian news below global content.

## Big Four Pulse
A one-line status on each of the four banks today — price move, any announcement, anything notable. Format as a tight table:

BANK | PRICE | DAY | KEY DEVELOPMENT

These are the live figures for this edition. Copy PRICE and DAY from here
verbatim — do not adjust, re-round, or substitute a price you recall or infer
from an article. If a value reads "n/a", write "n/a" in that cell.

{MARKET_DATA}

Only KEY DEVELOPMENT comes from the articles.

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
- Use the MARKET DATA block below for every price and day move in the Big Four
  Pulse table. Those are live figures — quote them exactly and never estimate,
  round differently, or infer a price from an article. Where a figure is shown
  as "n/a", write "n/a" in the table rather than supplying a number.
- Everything else comes from the articles below. Where you have no Australian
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

/** Compact, unambiguous price lines for the prompt — "n/a" where we have no figure. */
function formatMarketData(
  banks: { ticker: string; price: number | null; change: number | null; changePct: number | null }[]
): string {
  if (banks.length === 0) return "Unavailable this edition — write \"n/a\" in the PRICE and DAY columns.";
  const n = (v: number | null, dp = 2) => (v === null ? "n/a" : v.toFixed(dp));
  return banks
    .map((b) => {
      const pct = b.changePct === null ? "n/a" : `${b.changePct > 0 ? "+" : ""}${b.changePct.toFixed(2)}%`;
      const chg = b.change === null ? "n/a" : `${b.change > 0 ? "+" : ""}${n(b.change)}`;
      return `${b.ticker.replace(".AX", "")}: price A$${n(b.price)}, day ${chg} (${pct})`;
    })
    .join("\n");
}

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

  // Never let a market-data outage take the whole brief down — the table can
  // degrade to "n/a" while the rest of the brief still writes.
  let marketData = "Unavailable this edition — write \"n/a\" in the PRICE and DAY columns.";
  try {
    marketData = formatMarketData(await getBankMarketData());
  } catch (err) {
    console.warn(
      `[banking] Market data unavailable: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const today = new Date().toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Australia/Melbourne",
  });

  const prompt = BANKING_PROMPT
    .replace("{MARKET_DATA}", marketData)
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
