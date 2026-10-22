// Real NFL slates for the NFL brief.
//
// The brief must cover every game of the previous and following week. RSS
// headlines cannot supply that — they carry whichever handful of games made
// the news — so asking the model for a full slate from feeds alone invites
// invented scores. ESPN's public scoreboard returns the actual fixture list,
// final scores and venues per week, so the model is given the slate as fact
// and writes only the analysis around it.

const SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

export type NflGame = {
  date: string;
  away: string;
  home: string;
  awayScore: number | null;
  homeScore: number | null;
  status: string;
  completed: boolean;
  venue?: string;
};

export type NflWeek = {
  week: number;
  season: number;
  games: NflGame[];
};

type EspnCompetitor = {
  homeAway: "home" | "away";
  score?: string;
  team?: { abbreviation?: string; displayName?: string };
};

const n = (v: unknown): number | null => {
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : null;
};

function parseWeek(payload: unknown): NflWeek | null {
  const j = payload as {
    season?: { year?: number };
    week?: { number?: number };
    events?: {
      date?: string;
      competitions?: {
        competitors?: EspnCompetitor[];
        status?: { type?: { description?: string; completed?: boolean } };
        venue?: { fullName?: string };
      }[];
    }[];
  };
  const week = j.week?.number;
  const season = j.season?.year;
  if (typeof week !== "number" || typeof season !== "number") return null;

  const games: NflGame[] = (j.events ?? []).flatMap((e) => {
    const c = e.competitions?.[0];
    if (!c) return [];
    const home = c.competitors?.find((x) => x.homeAway === "home");
    const away = c.competitors?.find((x) => x.homeAway === "away");
    if (!home?.team?.abbreviation || !away?.team?.abbreviation) return [];
    const completed = c.status?.type?.completed === true;
    return [
      {
        date: (e.date ?? "").slice(0, 10),
        away: away.team.abbreviation,
        home: home.team.abbreviation,
        // Scores are a meaningless 0-0 until a game is played.
        awayScore: completed ? n(away.score) : null,
        homeScore: completed ? n(home.score) : null,
        status: c.status?.type?.description ?? "Scheduled",
        completed,
        venue: c.venue?.fullName,
      },
    ];
  });

  return { week, season, games };
}

async function fetchWeek(season: number, week: number): Promise<NflWeek | null> {
  const url = `${SCOREBOARD}?seasontype=2&week=${week}&dates=${season}`;
  const res = await fetch(url, { next: { revalidate: 900 } });
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status} for week ${week}`);
  return parseWeek(await res.json());
}

/**
 * The week just played and the week coming up. ESPN's unparameterised
 * scoreboard reports the *current* week, which is the upcoming slate once the
 * previous one finishes — so "following" is that current week and "previous"
 * is the one before it.
 */
export async function fetchNflWeeks(): Promise<{
  previous: NflWeek | null;
  following: NflWeek | null;
}> {
  const res = await fetch(SCOREBOARD, { next: { revalidate: 900 } });
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status}`);
  const current = parseWeek(await res.json());
  if (!current) return { previous: null, following: null };

  const [previous, following] = await Promise.all([
    current.week > 1
      ? fetchWeek(current.season, current.week - 1).catch(() => null)
      : Promise.resolve(null),
    fetchWeek(current.season, current.week).catch(() => null),
  ]);

  return { previous: previous ?? null, following: following ?? current };
}

/** Plain-text slate for the prompt. One line per game, no invented detail. */
export function formatWeek(label: string, wk: NflWeek | null): string {
  if (!wk || wk.games.length === 0) {
    return `${label}: unavailable this edition — say so rather than listing games.`;
  }
  const lines = wk.games.map((g) => {
    const score =
      g.completed && g.awayScore !== null && g.homeScore !== null
        ? `${g.away} ${g.awayScore} at ${g.home} ${g.homeScore} (final)`
        : `${g.away} at ${g.home} (${g.status})`;
    return `- ${g.date}: ${score}${g.venue ? ` — ${g.venue}` : ""}`;
  });
  return `${label} — Week ${wk.week}, ${wk.season} season, ${wk.games.length} games:\n${lines.join("\n")}`;
}
