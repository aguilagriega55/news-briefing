// International football — shared by both the FOOTBALL and WORLD CUP tabs.
const INTL_FOOTBALL = [
  { name: "BBC Sport Football", url: "http://feeds.bbci.co.uk/sport/football/rss.xml" },
  { name: "MARCA English Football", url: "https://e00-marca.uecdn.es/rss/en/football.xml" },
  { name: "ESPN Soccer", url: "https://www.espn.com/espn/rss/soccer/news" },
  { name: "Sky Sports Football", url: "https://www.skysports.com/rss/12040" },
  { name: "FourFourTwo", url: "https://www.fourfourtwo.com/feeds/all" },
  { name: "The Guardian Football", url: "https://www.theguardian.com/football/rss" },
];

// Soccer for the SPORTS tab's "## Football" subsection: international + Liga
// MX + Pumas-targeted feeds. The Google News queries guarantee Pumas men's and
// women's coverage, which the general Mexican feeds bury behind the rest of
// Liga MX.
const SOCCER_FEEDS = [
  ...INTL_FOOTBALL,
  { name: "Record Mexico", url: "https://www.record.com.mx/rss" },
  { name: "Reforma Deportes", url: "https://www.reforma.com/rss/deportes.xml" },
  { name: "ESPN Mexico", url: "https://espndeportes.espn.com/rss/news" },
  { name: "Pumas UNAM (Google News)", url: "https://news.google.com/rss/search?q=%22Pumas+UNAM%22+Liga+MX&hl=es-419&gl=MX&ceid=MX:es-419" },
  { name: "Pumas Femenil (Google News)", url: "https://news.google.com/rss/search?q=%22Pumas+Femenil%22&hl=es-419&gl=MX&ceid=MX:es-419" },
];

// Temporal WORLD CUP tab: international coverage + ESPN Mexico for El Tri.
const WORLDCUP_FEEDS = [
  ...INTL_FOOTBALL,
  { name: "ESPN Mexico", url: "https://espndeportes.espn.com/rss/news" },
];

// NFL tab. NFL.com (/feeds/rss/news) and The Athletic (/nfl/feed/) are both
// named as sources in the editorial prompt but serve 404 to a feed reader, so
// they are omitted here rather than left in as silent no-ops — same reasoning
// as the AFL feed list below. Yahoo covers the gap.
const NFL_FEEDS = [
  { name: "ESPN NFL", url: "https://www.espn.com/espn/rss/nfl/news" },
  { name: "ProFootballTalk", url: "https://profootballtalk.nbcsports.com/feed/" },
  { name: "CBS Sports NFL", url: "https://www.cbssports.com/rss/headlines/nfl/" },
  { name: "Yahoo NFL", url: "https://sports.yahoo.com/nfl/rss" },
];

export const RSS_FEEDS: Record<string, { name: string; url: string }[]> = {
  finance: [
    { name: "CNBC Top News", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
    { name: "MarketWatch", url: "https://feeds.marketwatch.com/marketwatch/topstories/" },
    { name: "Financial Times", url: "https://www.ft.com/rss/home" },
    { name: "Yahoo Finance", url: "https://finance.yahoo.com/news/rssindex" },
    { name: "Bloomberg", url: "https://feeds.bloomberg.com/markets/news.rss" },
    { name: "WSJ Markets", url: "https://feeds.a.dj.com/rss/RSSMarketsMain.xml" },
  ],
  // Macro / central-bank section. Deliberately built from feeds already proven
  // live elsewhere in this file (banking, business, finance) rather than new
  // economics URLs — the central banks publish decisions and statements
  // straight to RSS, which is where the GDP/CPI/rate story actually breaks.
  // The Google News query is the one invented entry: it catches data releases
  // (ABS, BLS, Eurostat prints) that no single publisher feed reliably carries.
  economy: [
    { name: "Guardian Economics", url: "https://www.theguardian.com/business/economics/rss" },
    { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
    { name: "ECB News", url: "https://www.ecb.europa.eu/rss/press.html" },
    { name: "Bank of England", url: "https://www.bankofengland.co.uk/rss/news" },
    { name: "RBA Media Releases", url: "https://www.rba.gov.au/rss/rss-cb-media-releases.xml" },
    { name: "Financial Times", url: "https://www.ft.com/rss/home" },
    { name: "Macro Data (Google News)", url: "https://news.google.com/rss/search?q=inflation+OR+GDP+OR+%22interest+rates%22+central+bank&hl=en-AU&gl=AU&ceid=AU:en" },
  ],
  politics: [
    { name: "BBC World", url: "http://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "The Guardian World", url: "https://www.theguardian.com/world/rss" },
    { name: "The Hill", url: "https://thehill.com/news/feed/" },
    { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml" },
    { name: "The Guardian US", url: "https://www.theguardian.com/us-news/rss" },
    { name: "The Guardian Australia", url: "https://www.theguardian.com/australia-news/rss" },
  ],
  australia: [
    { name: "ABC Australia", url: "https://www.abc.net.au/news/feed/51120/rss.xml" },
    { name: "ABC Australia Top Stories", url: "https://www.abc.net.au/news/feed/45910/rss.xml" },
    { name: "The Guardian Australia", url: "https://www.theguardian.com/australia-news/rss" },
    { name: "SMH Top Stories", url: "https://www.smh.com.au/rss/feed.xml" },
    { name: "The Age", url: "https://www.theage.com.au/rss/feed.xml" },
    { name: "ABC Melbourne", url: "https://www.abc.net.au/news/feed/1534/rss.xml" },
  ],
  // Australian politics. Every URL here was probed live on 3 Oct 2026 — the
  // originally specified paths were mostly dead (ABC 2942 → 500, SMH and Age
  // /politics/rss.xml → 404, Herald Sun → unparseable XML) and rss-fetcher
  // drops failures silently via Promise.allSettled, so the section would have
  // run on two general-interest feeds without ever reporting a problem.
  // Same publishers, corrected paths; Nine mastheads use /rss/politics/federal.
  // Herald Sun has no working feed (already noted for the AFL section above),
  // so Victorian coverage comes from The Age's Victoria feed instead, and the
  // Google News query guarantees the mandatory VIC ELECTION story.
  auspol: [
    { name: "ABC Politics", url: "https://www.abc.net.au/news/feed/1538/rss.xml" },
    { name: "The Guardian Australia Politics", url: "https://www.theguardian.com/australia-news/australian-politics/rss" },
    { name: "SMH Politics", url: "https://www.smh.com.au/rss/politics/federal.xml" },
    { name: "The Age Politics", url: "https://www.theage.com.au/rss/politics/federal.xml" },
    { name: "The Age Victoria", url: "https://www.theage.com.au/rss/national/victoria.xml" },
    { name: "The Conversation AU Politics", url: "https://theconversation.com/au/politics/articles.atom" },
    { name: "Victorian Election (Google News)", url: "https://news.google.com/rss/search?q=%22Victorian+election%22+OR+%22Victorian+state+election%22&hl=en-AU&gl=AU&ceid=AU:en" },
  ],
  // Australian opinion and commentary. Every item here must carry a direct
  // publisher URL, because the cards link straight to the article — which
  // rules out the Google News byline queries used elsewhere in this file:
  // their <link> is a news.google.com redirect, not the real article.
  //
  // ABC Opinion is a named priority source but has no feed: /news/opinion
  // 404s, a Google News site: query returns nothing, and the numeric ABC
  // feeds serve general news or sport. It is omitted rather than faked with a
  // general ABC feed that would fill the tab with straight reporting.
  //
  // The Conversation is a deliberate fallback, not a priority source. Guardian
  // and Crikey together yield only ~10 pieces in a 48-hour window, which is
  // thin for a 4-6 piece brief; the prompt uses The Conversation only when the
  // priority outlets come up short.
  opinion: [
    { name: "Guardian Australia Opinion", url: "https://www.theguardian.com/au/commentisfree/rss" },
    { name: "Crikey", url: "https://www.crikey.com.au/feed/" },
    { name: "The Conversation AU", url: "https://theconversation.com/au/articles.atom" },
  ],
  nfl: NFL_FEEDS,
  worldcup: WORLDCUP_FEEDS,
  // SPORTS covers five sports in one brief: F1, football, AFL, rugby and
  // cricket. NFL moved out to its own tab, so its feeds are no longer here.
  // cricket.com.au and Fox Sports Australia are named in the editorial prompt
  // but serve 404 / malformed XML to a feed reader; ESPNcricinfo, BBC and the
  // Guardian carry those beats instead.
  sports: [
    // F1
    { name: "Formula 1", url: "https://www.formula1.com/content/fom-website/en/latest/all.xml" },
    { name: "Autosport F1", url: "https://www.autosport.com/rss/feed/f1" },
    { name: "BBC Sport F1", url: "http://feeds.bbci.co.uk/sport/formula1/rss.xml" },
    { name: "Motorsport.com", url: "https://www.motorsport.com/rss/f1/news/" },

    // Football — international, Liga MX and Pumas
    ...SOCCER_FEEDS,

    // AFL
    { name: "Guardian AFL", url: "https://www.theguardian.com/sport/afl/rss" },
    { name: "ABC Grandstand", url: "https://www.abc.net.au/news/feed/2942460/rss.xml" },

    // Rugby
    { name: "BBC Rugby Union", url: "http://feeds.bbci.co.uk/sport/rugby-union/rss.xml" },
    { name: "Guardian Rugby Union", url: "https://www.theguardian.com/sport/rugby-union/rss" },

    // Cricket
    { name: "ESPNcricinfo", url: "https://www.espncricinfo.com/rss/content/story/feeds/0.xml" },
    { name: "BBC Cricket", url: "http://feeds.bbci.co.uk/sport/cricket/rss.xml" },
    { name: "Guardian Cricket", url: "https://www.theguardian.com/sport/cricket/rss" },
  ],
  // AFL finals. The Google News queries are load-bearing: the odds/tips angle
  // this section is built around lives on SEN, CODE, Fox Sports and bookmaker
  // preview pages that publish no usable RSS of their own. Fox Sports, Herald
  // Sun, SEN and The Roar were all specified but serve 404/403/empty to a feed
  // reader, so they are omitted rather than left in as silent no-ops.
  afl: [
    { name: "AFL.com.au", url: "https://www.afl.com.au/rss" },
    { name: "Guardian AFL", url: "https://www.theguardian.com/sport/afl/rss" },
    { name: "ABC Sport", url: "https://www.abc.net.au/news/feed/45924/rss.xml" },
    { name: "The Age AFL", url: "https://www.theage.com.au/rss/sport/afl.xml" },
    { name: "Zero Hanger", url: "https://www.zerohanger.com/feed/" },
    { name: "AFL Tips & Odds (Google News)", url: "https://news.google.com/rss/search?q=AFL+finals+odds+OR+tips+OR+predictions&hl=en-AU&gl=AU&ceid=AU:en" },
    { name: "AFL Finals (Google News)", url: "https://news.google.com/rss/search?q=AFL+finals+team+news+OR+injury&hl=en-AU&gl=AU&ceid=AU:en" },
  ],
  tech: [
    { name: "The Verge", url: "https://www.theverge.com/rss/index.xml" },
    { name: "Wired", url: "https://www.wired.com/feed/rss" },
    { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index" },
    { name: "TechCrunch", url: "https://techcrunch.com/feed/" },
    { name: "MIT Tech Review", url: "https://www.technologyreview.com/feed/" },
    { name: "Hacker News", url: "https://hnrss.org/frontpage" },
  ],
  // The brief leads on Australian banking and must never bury it under global
  // news, but the global trade press does not cover Big Four staffing, APRA or
  // ASX announcements. AFR has no public feed (404) and ASX's announcements
  // feed serves malformed XML, so the Australian lead comes from APRA direct,
  // ABC Business, and targeted Google News queries — the same technique used
  // for auspol. Google News links are redirects, which is fine here: this tab
  // renders prose, not linked story cards.
  banking: [
    // Australian banks and regulators — the lead story comes from here
    { name: "Big Four (Google News)", url: "https://news.google.com/rss/search?q=CBA+OR+Westpac+OR+NAB+OR+ANZ+bank+Australia&hl=en-AU&gl=AU&ceid=AU:en" },
    { name: "AU Bank Jobs (Google News)", url: "https://news.google.com/rss/search?q=Australian+bank+jobs+OR+redundancies+OR+restructure+CBA+OR+NAB+OR+ANZ+OR+Westpac&hl=en-AU&gl=AU&ceid=AU:en" },
    { name: "ANZ (Google News)", url: "https://news.google.com/rss/search?q=%22ANZ%22+bank+Australia&hl=en-AU&gl=AU&ceid=AU:en" },
    { name: "APRA", url: "https://www.apra.gov.au/rss.xml" },
    { name: "APRA (Google News)", url: "https://news.google.com/rss/search?q=APRA+Australian+Prudential+Regulation+Authority&hl=en-AU&gl=AU&ceid=AU:en" },
    { name: "ABC Business", url: "https://www.abc.net.au/news/feed/51892/rss.xml" },

    // Central banks
    { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
    { name: "ECB News", url: "https://www.ecb.europa.eu/rss/press.html" },
    { name: "Bank of England", url: "https://www.bankofengland.co.uk/rss/news" },
    { name: "RBA Speeches", url: "https://www.rba.gov.au/rss/rss-cb-speeches.xml" },
    { name: "RBA Media Releases", url: "https://www.rba.gov.au/rss/rss-cb-media-releases.xml" },
    // Banking trade press
    { name: "Banking Dive", url: "https://www.bankingdive.com/feeds/news/" },
    { name: "Finextra", url: "https://www.finextra.com/rss/headlines.aspx" },
    // Markets / finance majors
    { name: "Bloomberg Finance", url: "https://feeds.bloomberg.com/markets/news.rss" },
    { name: "CNBC Finance", url: "https://www.cnbc.com/id/10000664/device/rss/rss.html" },
    { name: "Financial Times", url: "https://www.ft.com/rss/home" },
    { name: "WSJ Markets", url: "https://feeds.a.dj.com/rss/RSSMarketsMain.xml" },
    { name: "MarketWatch", url: "https://feeds.marketwatch.com/marketwatch/topstories/" },
  ],
  business: [
    { name: "SmartCompany", url: "https://www.smartcompany.com.au/feed/" },
    { name: "Dynamic Business", url: "https://dynamicbusiness.com.au/feed" },
    { name: "ABC News", url: "https://www.abc.net.au/news/feed/45910/rss.xml" },
    { name: "Sydney Morning Herald", url: "https://www.smh.com.au/rss/feed.xml" },
    { name: "InnovationAus", url: "https://www.innovationaus.com/feed/" },
    { name: "Startup Daily", url: "https://www.startupdaily.net/feed/" },
    { name: "Guardian Economy", url: "https://www.theguardian.com/business/economics/rss" },
  ],
  latest: [
    { name: "NPR News", url: "https://feeds.npr.org/1001/rss.xml" },
    { name: "BBC Top Stories", url: "http://feeds.bbci.co.uk/news/rss.xml" },
    { name: "CBS News", url: "https://www.cbsnews.com/latest/rss/main" },
    { name: "ABC Australia", url: "https://www.abc.net.au/news/feed/45910/rss.xml" },
    { name: "The Guardian", url: "https://www.theguardian.com/world/rss" },
    { name: "CNBC", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  ],
  // PHILOSOPHY tab, items 1-4 (items 5-7 are books, lib/philosophy-books.ts).
  // Priority order per the editorial brief. New Statesman's own path
  // (/feeds/all/rss.xml) 403s every request regardless of User-Agent — probed
  // live 1 Dec 2026 — so this uses its general /feed/ instead, same publisher.
  philosophy: [
    { name: "Aeon", url: "https://aeon.co/feed.rss" },
    { name: "Psyche", url: "https://psyche.co/feed" },
    { name: "The Atlantic Ideas", url: "https://www.theatlantic.com/feed/channel/ideas/" },
    { name: "LSE Impact Blog", url: "https://feeds.feedburner.com/ImpactOfSocialSciences" },
    { name: "New Statesman", url: "https://www.newstatesman.com/feed/" },
  ],
};
