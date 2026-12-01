export type Section = {
  id: string;
  label: string;
  color: string;
  sources: string;
};

export const SECTIONS: Section[] = [
  { id: "latest",    label: "TOP NEWS",  color: "#000000", sources: "Reuters · BBC · AP · ABC" },
  { id: "australia", label: "AUSTRALIA", color: "#16a34a", sources: "ABC · The Age · SMH · Guardian AU" },
  { id: "auspol",    label: "AU POLITICS", color: "#0369a1", sources: "ABC Politics · Guardian AU · SMH · The Age" },
  { id: "opinion",   label: "OPINION",   color: "#9d174d", sources: "Guardian AU · The Monthly · Crikey · The Conversation" },
  { id: "politics",  label: "POLITICS",  color: "#1d4ed8", sources: "Reuters · BBC · Guardian · AP" },
  { id: "finance",   label: "FINANCE",   color: "#b45309", sources: "Reuters · CNBC · Bloomberg · FT" },
  { id: "economy",   label: "ECONOMY",   color: "#475569", sources: "Fed · ECB · BoE · RBA · Guardian" },
  { id: "business",  label: "BUSINESS",  color: "#7c3aed", sources: "AFR · SmartCompany · ABC Business" },
  { id: "banking",   label: "BANKING",   color: "#0f766e", sources: "Reuters · FT · Bloomberg · RBA" },
  { id: "nfl",       label: "NFL",       color: "#dc2626", sources: "ESPN · NFL.com · The Athletic" },
  { id: "worldcup",  label: "WORLD CUP", color: "#ca8a04", sources: "FIFA · BBC · ESPN · MARCA" },
  { id: "sports",    label: "SPORTS",    color: "#9333ea", sources: "F1 · Football · AFL · Rugby · Cricket" },
  { id: "riddles",   label: "RIDDLES & STORIES", color: "#7c2d12", sources: "Seasonal riddles · Public-domain literature" },
  { id: "philosophy", label: "PHILOSOPHY", color: "#4338ca", sources: "Aeon · Psyche · The Atlantic · LSE Impact · New Statesman" },
];

// Backward-compat alias (used by page.tsx, history pages)
export const sections = SECTIONS;

export const STORY_COUNT: Record<string, number> = {
  // The editorial brief for every news tab is exactly 7 items.
  latest: 7,
  australia: 7,
  auspol: 7,
  opinion: 7,
  politics: 7,
  finance: 7,
  economy: 7,
  business: 7,
  worldcup: 6,
  // Articles only (items 1-4 of the 7-item tab). Items 5-7 are books, appended
  // in app/api/news/route.ts from lib/philosophy-books.ts — Haiku never sees
  // or counts them.
  philosophy: 4,
};
// BANKING, NFL and SPORTS have no entry: they render as markdown briefs
// (lib/banking-brief.ts, lib/sports-brief.ts), not as a fixed-count article
// list, so a count here would be read by nothing.

export const RIDDLES_SECTION_ID = "riddles";

export const sectionIds = SECTIONS.map((s) => s.id);

// ── World Cup tab lifecycle ──────────────────────────────────
// Ongoing football coverage lives in the SPORTS brief's "## Football" section
// and is always shown. The WORLD CUP tab (id "worldcup") is separate and
// temporal — only during the tournament window,
// evaluated against the Melbourne (AEST) local date. Removing it just slides
// the following tabs up; no reordering needed.
export const WORLDCUP_WINDOW = { start: "2026-06-11", end: "2026-07-19" };

// Current YYYY-MM-DD in Melbourne, independent of device/server timezone.
export function melbourneDate(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Australia/Melbourne" });
}

export function isWorldCupActive(date: string = melbourneDate()): boolean {
  return date >= WORLDCUP_WINDOW.start && date <= WORLDCUP_WINDOW.end;
}

// SECTIONS minus any out-of-window lifecycle tabs (currently just worldcup).
export function getVisibleSections(date: string = melbourneDate()): Section[] {
  return SECTIONS.filter((s) => s.id !== "worldcup" || isWorldCupActive(date));
}
