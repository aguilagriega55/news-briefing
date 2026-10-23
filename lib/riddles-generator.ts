import { melbourneDate } from "./sections";

// Same model the rest of this app's generation uses (haiku-summariser,
// banking-brief). Named so swapping the whole tab onto a stronger model is a
// one-line change.
const MODEL = "claude-haiku-4-5-20251001";

// Mirrors the regex in haiku-summariser.ts — kept local so this module doesn't
// widen that file's exported surface. Excludes Latin accents so Spanish text
// ("acertijo", "qué", "niño") survives untouched.
const EMOJI_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;
/**
 * Coerce whatever the model returned into text. It occasionally answers a
 * string field with a number or an array of lines, and a bare .replace() on
 * that throws and takes the entire brief down with it — one malformed field
 * should cost that field, not the tab.
 */
function asText(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join("\n");
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

/** Single-line fields: strip emoji and collapse every whitespace run. */
const cleanLine = (s: unknown): string =>
  asText(s).replace(EMOJI_RE, "").replace(/\s{2,}/g, " ").trim();

/**
 * Multi-line fields (riddle lines, story paragraphs). Tidies horizontal
 * whitespace only — line and paragraph breaks are load-bearing here, and
 * cleanLine's `\s{2,}` would eat the blank line between paragraphs and
 * flatten a three-paragraph excerpt into one block.
 */
const cleanBlock = (s: unknown): string =>
  asText(s)
    .replace(EMOJI_RE, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Deliberately NOT run through toAustralianEnglish(): the riddles are partly
// Spanish, and the story excerpts are quotations of fixed historical text.
// Re-spelling either would corrupt it.

export type RiddleLanguage = "es" | "en";

export type Riddle = {
  language: RiddleLanguage;
  theme: string;
  riddle: string;
  /** The same riddle in the other language, so the whole family can play. */
  translation: string;
  answer: string;
  answer_translation: string;
};

export type StoryExcerpt = {
  author: string;
  work: string;
  /** Publication year of the work, as a display string. */
  year: string;
  language: RiddleLanguage;
  /** 2-3 paragraphs, separated by blank lines. */
  excerpt: string;
  /** One line on why this passage is worth reading. */
  note: string;
};

export type Challenge = {
  /** logic | lateral | wordplay | numbers | spatial */
  type: string;
  language: RiddleLanguage;
  challenge: string;
  /** The same challenge in the other language. */
  translation: string;
  /** A nudge that narrows the problem without giving it away. */
  hint: string;
  answer: string;
  answer_translation: string;
};

export type RiddlesPayload = {
  season: string;
  /** Weather character of the season in Melbourne, for riddle material. */
  weather: string;
  /** Celebrations falling in or near this date, Australian and Mexican. */
  celebrations: string[];
  themes: string[];
  riddles: Riddle[];
  challenges: Challenge[];
  stories: StoryExcerpt[];
};

// ── Public-domain author roster ──────────────────────────────────
// The allowlist is enforced in code, not just asked for in the prompt, because
// "famous author" and "public domain" are not the same thing: Borges (d. 1986)
// and García Márquez (d. 2014) are both still in copyright in Australia, which
// runs life + 70 years. Everyone below died before 1956, so their work is
// public domain here. Spanish-language and Australian authors are included
// deliberately — this brief is for a Melbourne family that reads both.
type PublicDomainAuthor = {
  name: string;
  died: number;
  language: RiddleLanguage;
};

export const PUBLIC_DOMAIN_AUTHORS: PublicDomainAuthor[] = [
  { name: "Franz Kafka",               died: 1924, language: "en" },
  { name: "Anton Chekhov",             died: 1904, language: "en" },
  { name: "Virginia Woolf",            died: 1941, language: "en" },
  { name: "Katherine Mansfield",       died: 1923, language: "en" },
  { name: "Edgar Allan Poe",           died: 1849, language: "en" },
  { name: "Oscar Wilde",               died: 1900, language: "en" },
  { name: "Charles Dickens",           died: 1870, language: "en" },
  { name: "Mary Shelley",              died: 1851, language: "en" },
  { name: "Bram Stoker",               died: 1912, language: "en" },
  { name: "Leo Tolstoy",               died: 1910, language: "en" },
  { name: "Guy de Maupassant",         died: 1893, language: "en" },
  { name: "Henry Lawson",              died: 1922, language: "en" },
  { name: "Banjo Paterson",            died: 1941, language: "en" },
  { name: "Miguel de Cervantes",       died: 1616, language: "es" },
  { name: "Rubén Darío",               died: 1916, language: "es" },
  { name: "Horacio Quiroga",           died: 1937, language: "es" },
  { name: "Gustavo Adolfo Bécquer",    died: 1870, language: "es" },
  { name: "Emilia Pardo Bazán",        died: 1921, language: "es" },
  { name: "José Martí",                died: 1895, language: "es" },
  { name: "Sor Juana Inés de la Cruz", died: 1695, language: "es" },
];

const normaliseName = (s: string) =>
  (s ?? "")
    .normalize("NFD")
    // Drop combining diacritics (U+0300-U+036F) so "Darío" matches "Dario".
    .split("")
    .filter((ch) => {
      const c = ch.codePointAt(0) ?? 0;
      return c < 0x300 || c > 0x36f;
    })
    .join("")
    .toLowerCase()
    .trim();

const ALLOWED_AUTHORS = new Set(
  PUBLIC_DOMAIN_AUTHORS.map((a) => normaliseName(a.name))
);

export const isPublicDomainAuthor = (name: string): boolean =>
  ALLOWED_AUTHORS.has(normaliseName(name));

// ── Season, weather and celebrations ─────────────────────────────
// Southern-hemisphere seasons, evaluated against the Melbourne date so nothing
// flips based on where the cron happens to run. Weather and celebrations stack
// on top of the season: late October is spring, "four seasons in one day", and
// Halloween at once.

const SOUTHERN_SEASONS: Record<number, string> = {
  1: "summer",  2: "summer",  3: "autumn",
  4: "autumn",  5: "autumn",  6: "winter",
  7: "winter",  8: "winter",  9: "spring",
  10: "spring", 11: "spring", 12: "summer",
};

/** What the season actually feels like in Melbourne — riddle material. */
const SEASON_WEATHER: Record<string, string> = {
  spring:
    "blossom and pollen, sudden cold snaps, hail, gusty northerlies, thunderstorms, the city's four-seasons-in-one-day reputation at its worst",
  summer:
    "dry heat and heatwaves, northerly winds, bushfire smoke, cicadas, late sunsets, the cool change rolling in off the bay",
  autumn:
    "cold clear mornings, fog over the Yarra, plane trees turning, still air, early sunsets, the first heaters of the year",
  winter:
    "grey drizzle, southerly fronts, frost on the oval, short days, fog, the wind coming straight off the Southern Ocean",
};

/**
 * Celebrations this Melbourne-based, Mexican-Australian family actually marks.
 * Both calendars are here deliberately — the riddles are bilingual and so is
 * the household. Movable feasts (Melbourne Cup, Mother's and Father's Day) are
 * computed rather than hardcoded so they do not silently drift year to year.
 */
type Celebration = { name: string; month: number; from: number; to: number };

const FIXED_CELEBRATIONS: Celebration[] = [
  { name: "Año Nuevo / New Year",          month: 1,  from: 1,  to: 2  },
  { name: "Día de Reyes",                  month: 1,  from: 5,  to: 6  },
  { name: "Australia Day",                 month: 1,  from: 25, to: 26 },
  { name: "Día de la Candelaria",          month: 2,  from: 2,  to: 2  },
  { name: "Valentine's Day",               month: 2,  from: 14, to: 14 },
  { name: "ANZAC Day",                     month: 4,  from: 24, to: 25 },
  { name: "Cinco de Mayo",                 month: 5,  from: 5,  to: 5  },
  { name: "AFL Grand Final",               month: 9,  from: 24, to: 30 },
  { name: "Independencia de México",       month: 9,  from: 15, to: 16 },
  { name: "Halloween",                     month: 10, from: 24, to: 31 },
  { name: "Halloween",                     month: 11, from: 1,  to: 1  },
  { name: "Día de Muertos",                month: 10, from: 31, to: 31 },
  { name: "Día de Muertos",                month: 11, from: 1,  to: 3  },
  { name: "Las Posadas",                   month: 12, from: 16, to: 24 },
  { name: "Christmas / Navidad",           month: 12, from: 20, to: 26 },
  { name: "Boxing Day Test",               month: 12, from: 26, to: 30 },
  { name: "Nochevieja / New Year's Eve",   month: 12, from: 31, to: 31 },
];

/** Date of the nth given weekday in a month. weekday: 0=Sun … 6=Sat. */
function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
}

/** Celebrations whose date moves each year. */
function movableCelebrations(year: number, month: number, day: number): string[] {
  const out: string[] = [];
  // Melbourne Cup: first Tuesday in November. The week around it is the
  // Spring Racing Carnival, which is what the city actually talks about.
  if (month === 11) {
    const cup = nthWeekday(year, 11, 2, 1);
    if (day >= cup - 2 && day <= cup + 1) out.push("Melbourne Cup");
  }
  // Mother's Day: second Sunday in May. Father's Day: first Sunday in September.
  if (month === 5) {
    const d = nthWeekday(year, 5, 0, 2);
    if (day >= d - 1 && day <= d) out.push("Mother's Day / Día de las Madres");
  }
  if (month === 9) {
    const d = nthWeekday(year, 9, 0, 1);
    if (day >= d - 1 && day <= d) out.push("Father's Day");
  }
  return out;
}

export function getSeasonalThemes(date: string = melbourneDate()): {
  season: string;
  weather: string;
  celebrations: string[];
  themes: string[];
} {
  const [yyyy, mm, dd] = date.split("-").map(Number);
  const season = SOUTHERN_SEASONS[mm] ?? "spring";
  const weather = SEASON_WEATHER[season] ?? "";

  const celebrations = [
    ...new Set([
      ...FIXED_CELEBRATIONS.filter(
        (c) => c.month === mm && dd >= c.from && dd <= c.to
      ).map((c) => c.name),
      ...movableCelebrations(yyyy, mm, dd),
    ]),
  ];

  return { season, weather, celebrations, themes: [season, ...celebrations] };
}

// ── Daily rotation ───────────────────────────────────────────────
// The season is the only input that changes day to day, and on its own it is
// not enough: asked for "three spring riddles" the model converges on the same
// highest-probability answers every time — flower, bird, tree. Observed across
// two consecutive runs: {flower, arroyo, bird} then {flower, árbol, bird}.
// Rotating the subject matter by date forces genuinely different riddles, and
// rotating the author roster keeps the excerpts off the same famous openings.

const RIDDLE_SUBJECTS = [
  "weather and the sky",
  "animals and insects",
  "plants, trees and gardens",
  "food and cooking",
  "things found in a kitchen",
  "school, books and writing",
  "music and instruments",
  "the sea, rivers and rain",
  "sport and games",
  "tools and machines",
  "clothes and what people wear",
  "travel, roads and vehicles",
  "the night sky and space",
  "time, clocks and calendars",
  "colour, light and shadow",
  "houses and the things in them",
];

// Seven, not six: with six the four daily editions wrap exactly and midnight
// repeats morning. A count coprime with the two-per-edition step keeps every
// edition on a distinct pair.
const CHALLENGE_TYPES = [
  "logic", "lateral", "wordplay", "numbers", "spatial", "deduction", "estimation",
];

const EDITIONS = ["morning", "midday", "evening", "midnight"];

/** Days since epoch for a YYYY-MM-DD string — the rotation's clock. */
const dayNumber = (date: string): number =>
  Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/**
 * Three distinct subjects for this date and edition. Deterministic, so the
 * same edition regenerated twice is stable, while each new day — and each
 * edition within a day — gets a different set.
 */
export function subjectsFor(date: string, edition: string): string[] {
  const editionOffset = Math.max(0, EDITIONS.indexOf(edition));
  const base = dayNumber(date) * EDITIONS.length + editionOffset;
  return [0, 1, 2].map(
    (i) => RIDDLE_SUBJECTS[(base * 3 + i) % RIDDLE_SUBJECTS.length]
  );
}

/**
 * The full roster, rotated so a different author heads the list each day. The
 * allowlist check still accepts anyone on it — this only shifts which authors
 * the model reaches for first.
 */
/** Two different challenge types for this date and edition. */
export function challengeTypesFor(date: string, edition: string): string[] {
  const editionOffset = Math.max(0, EDITIONS.indexOf(edition));
  const base = dayNumber(date) * EDITIONS.length + editionOffset;
  return [0, 1].map(
    (i) => CHALLENGE_TYPES[(base * 2 + i) % CHALLENGE_TYPES.length]
  );
}

export function rosterFor(date: string): PublicDomainAuthor[] {
  const offset = dayNumber(date) % PUBLIC_DOMAIN_AUTHORS.length;
  return [
    ...PUBLIC_DOMAIN_AUTHORS.slice(offset),
    ...PUBLIC_DOMAIN_AUTHORS.slice(0, offset),
  ];
}

// ── Generation ───────────────────────────────────────────────────

const PAYLOAD_SCHEMA = `{
  "riddles": [
    {
      "language": "es" | "en",
      "theme": "one of the themes listed above",
      "riddle": "the riddle, 1-4 short lines, in the language named by \\"language\\"",
      "translation": "the same riddle in the OTHER language",
      "answer": "the answer, in the language named by \\"language\\"",
      "answer_translation": "the answer in the OTHER language"
    }
  ],
  "challenges": [
    {
      "type": "the challenge type assigned to it above",
      "language": "es" | "en",
      "challenge": "the problem, stated precisely and self-contained",
      "translation": "the same problem in the OTHER language",
      "hint": "one nudge that narrows the problem without giving the answer away",
      "answer": "the answer plus one line of reasoning, in the language named by \\"language\\"",
      "answer_translation": "the answer and reasoning in the OTHER language"
    }
  ],
  "stories": [
    {
      "author": "author name, exactly as spelled in the roster above",
      "work": "title of the work the passage comes from",
      "year": "publication year, e.g. 1915",
      "language": "es" | "en",
      "excerpt": "2-3 paragraphs, each separated by a blank line (\\n\\n)",
      "note": "one sentence on why this passage is worth reading"
    }
  ]
}`;

export async function generateRiddlesAndStories(
  edition: string
): Promise<RiddlesPayload> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not set");

  const today = melbourneDate();
  const { season, weather, celebrations, themes } = getSeasonalThemes(today);
  const subjects = subjectsFor(today, edition);
  const challengeTypes = challengeTypesFor(today, edition);
  const celebrationLine =
    celebrations.length > 0 ? celebrations.join(", ") : "none falling today";
  const celebrationRule =
    celebrations.length > 0
      ? `\n- A celebration is live, so riddle 3 is about ${celebrations[0]} — its objects, food, sounds or customs. For riddle 3 only, the celebration replaces the rotating subject listed below; riddles 1 and 2 keep theirs.`
      : "";
  const roster = rosterFor(today)
    .map((a) => `- ${a.name} (died ${a.died})`)
    .join("\n");

  const prompt = `Today is ${today} in Melbourne, Australia. This is the ${edition} edition.

You are writing the RIDDLES & STORIES section of a daily brief read by a Melbourne family: two parents and two teenagers (13-18). The family is bilingual — Spanish and English — and enjoys both.

Produce exactly 3 riddles and exactly 2 short story excerpts.

RIDDLES — rules:
- Season: ${season} in Melbourne. Its weather right now: ${weather}.
- Celebrations on or near today: ${celebrationLine}.
- Every riddle must sit in the season. Ground at least one in the SEASON'S WEATHER above — something the family would actually be feeling or seeing out the window this week.${celebrationRule}
- SUBJECTS FOR TODAY — riddle 1 is about ${subjects[0]}, riddle 2 about ${subjects[1]}, riddle 3 about ${subjects[2]}. The answer to each must come from its own subject. This rotates every edition so the family does not meet the same answers twice; a generic "a flower", "a bird" or "a tree" is only acceptable if that riddle's subject actually calls for it.
- Remember Melbourne is in the southern hemisphere: October is ${season}, not autumn.
- Write at least ONE riddle originally in Spanish and at least ONE originally in English.
- Each riddle must be solvable by a 13-year-old, with a single unambiguous answer. No trick questions with multiple defensible answers.
- Provide a faithful translation of both the riddle and its answer in the other language. A translated riddle does not need to rhyme, but it must still make sense.
- Riddles must be your own original work, not well-known ones copied verbatim.

INTELLECTUAL CHALLENGES — rules:
- Write exactly 2, harder than the riddles. These are for the whole table: a 13-year-old should be able to get somewhere with one, an adult should not find it instant.
- TYPES FOR TODAY — challenge 1 is ${challengeTypes[0]}, challenge 2 is ${challengeTypes[1]}. Match the type:
  logic = constraints to reconcile; lateral = an odd situation with a mundane explanation; wordplay = language itself is the puzzle; numbers = arithmetic or pattern reasoning, no calculator; spatial = shapes, folding, routes, arrangement; deduction = eliminate what cannot be true.
- Write one originally in Spanish and one originally in English, and translate both.
- Each must be fully self-contained and have ONE defensible answer. State every constraint needed to solve it. No "it depends", no missing information, no answers that rely on knowing a specific fact about the world.
- A wordplay challenge usually cannot survive translation intact. When the puzzle depends on the letters or sounds of one language, the translation should explain the puzzle rather than pretend to reproduce it.
- Give the answer with one line of reasoning, so a reader who gave up still learns the trick.
- Where a celebration above offers natural material, use it — but a good puzzle beats a forced seasonal reference.

STORY EXCERPTS — rules:
- Choose 2 different authors from this roster. These are the ONLY authors permitted, because their work is in the public domain in Australia:
${roster}
- Pick ONE Spanish-language author and ONE English-language author.
- Quote the passage accurately. If you are not confident you can reproduce a passage word for word, choose a different work you do know well — never invent or paraphrase a passage and present it as a quotation.
- 2-3 paragraphs each, separated by a blank line. Choose a passage that stands on its own without the surrounding plot.
- Prefer a passage that speaks to the current season or themes where one fits naturally; do not force it.

Return ONLY a valid JSON object in this shape:
${PAYLOAD_SCHEMA}

STYLE RULES:
- Do not use any emoji.
- Use Australian English spelling in the English riddles and in every "note" (e.g. organise, colour, centre).
- Leave the story excerpts spelled exactly as the author wrote them.

No markdown, no code fences, no explanation. Only the JSON object.`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 6000,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Haiku API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const text: string = data.content?.[0]?.text ?? "";

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}") + 1;
  if (start === -1) throw new Error("No JSON object in Haiku response");

  const parsed = JSON.parse(text.slice(start, end)) as {
    riddles?: Riddle[];
    challenges?: Challenge[];
    stories?: StoryExcerpt[];
  };

  const riddles = (parsed.riddles ?? []).map((r) => ({
    language: r.language === "es" ? ("es" as const) : ("en" as const),
    theme: cleanLine(r.theme),
    riddle: cleanBlock(r.riddle),
    translation: cleanBlock(r.translation),
    answer: cleanLine(r.answer),
    answer_translation: cleanLine(r.answer_translation),
  }));

  const challenges = (parsed.challenges ?? []).map((c, i) => ({
    // Fall back to the type we actually asked for: the model sometimes leaves
    // this blank, which would render an empty chip.
    type: cleanLine(c.type) || challengeTypes[i] || "",
    language: c.language === "es" ? ("es" as const) : ("en" as const),
    challenge: cleanBlock(c.challenge),
    translation: cleanBlock(c.translation),
    hint: cleanBlock(c.hint),
    answer: cleanBlock(c.answer),
    answer_translation: cleanBlock(c.answer_translation),
  }));

  // Enforce the roster in code. A model that reaches for Borges or García
  // Márquez despite the prompt would otherwise put in-copyright text — most
  // likely fabricated — in front of the reader.
  const stories = (parsed.stories ?? [])
    .filter((s) => {
      if (isPublicDomainAuthor(s.author)) return true;
      console.warn(
        `[riddles] Dropped excerpt — "${s.author}" is not on the public-domain roster`
      );
      return false;
    })
    .map((s) => ({
      author: cleanLine(s.author),
      work: cleanLine(s.work),
      year: cleanLine(s.year),
      language: s.language === "es" ? ("es" as const) : ("en" as const),
      // Wording is passed through untouched — it is a quotation. Only emoji
      // and stray horizontal whitespace are removed; paragraph breaks stay.
      excerpt: cleanBlock(s.excerpt),
      note: cleanLine(s.note),
    }));

  if (riddles.length === 0 && challenges.length === 0 && stories.length === 0) {
    throw new Error("Haiku returned no usable riddles, challenges or stories");
  }

  return { season, weather, celebrations, themes, riddles, challenges, stories };
}
