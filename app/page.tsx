"use client";

import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from "react";
import { SECTIONS, getVisibleSections, SUB_TABS } from "@/lib/sections";
import { Article } from "@/lib/supabase";
import LeadStory from "@/components/LeadStory";
import StoryRow from "@/components/StoryRow";
import SubTabNav from "@/components/SubTabNav";
import RiddlesPanel from "@/components/RiddlesPanel";
import SectionBrief from "@/components/SectionBrief";
import BanksTable from "@/app/components/BanksTable";
import EconomyTable from "@/app/components/EconomyTable";
import BankingMarketCapTable from "@/components/banking/BankingMarketCapTable";
import BigFourBankingDashboard from "@/components/banking/BigFourBankingDashboard";
import WorldCupPanel from "@/components/WorldCupPanel";
import TickerStrip from "@/components/TickerStrip";
import Link from "next/link";

type Edition = "morning" | "midday" | "evening" | "midnight";
type SectionState = "idle" | "loading" | "loaded" | "error";

interface SectionResult {
  state: SectionState;
  articles: Article[];
  cached: boolean;
  fetched_at: string;
  error: string;
}

const EDITION_CYCLE: Edition[] = ["morning", "midday", "evening", "midnight"];
const EDITION_LABELS: Record<Edition, string> = {
  morning:  "6AM",
  midday:   "12PM",
  evening:  "6PM",
  midnight: "12AM",
};

function getCurrentEdition(): Edition {
  const h = new Date().getHours();
  if (h >= 5  && h < 11) return "morning";
  if (h >= 11 && h < 17) return "midday";
  if (h >= 17 && h < 23) return "evening";
  return "midnight";
}

function cycleEdition(current: Edition): Edition {
  const idx = EDITION_CYCLE.indexOf(current);
  return EDITION_CYCLE[(idx + 1) % EDITION_CYCLE.length];
}

function initResults(sections: typeof SECTIONS): Record<string, SectionResult> {
  return Object.fromEntries(
    sections.map((s) => [
      s.id,
      { state: "idle", articles: [], cached: false, fetched_at: "", error: "" },
    ])
  );
}

/** Melbourne wall clock. Zone abbreviation is derived — AEDT in summer. */
function melbourneStamp(d: Date): string {
  const date = d.toLocaleDateString("en-AU", {
    timeZone: "Australia/Sydney",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const zone =
    new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Sydney",
      timeZoneName: "short",
    })
      .formatToParts(d)
      .find((part) => part.type === "timeZoneName")?.value ?? "AEST";
  return `${date}, ${time} ${zone}`;
}

/** Nothing ever notifies — this only exists to read a browser-only value. */
const noopSubscribe = () => () => {};

/**
 * Section heading for the Big Four dashboard. The clock is read through
 * useSyncExternalStore so the server snapshot is empty and there is no
 * hydration mismatch; the string is stable within the minute.
 */
function BigFourHeading() {
  const stamp = useSyncExternalStore(
    noopSubscribe,
    () => melbourneStamp(new Date()),
    () => "",
  );

  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: "12px",
        flexWrap: "wrap",
        padding: "22px 0 2px",
      }}
    >
      <h2
        style={{
          margin: 0,
          fontFamily: "var(--font-ui)",
          fontSize: "15px",
          fontWeight: 700,
          color: "#000",
          letterSpacing: "0.02em",
        }}
      >
        Big Four — Full Snapshot
      </h2>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: "10px",
          color: "#999",
          letterSpacing: "0.04em",
        }}
      >
        {stamp ? `Last updated ${stamp}` : ""}
      </span>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div style={{ margin: "0 -16px" }}>
      <div style={{ padding: "16px", borderBottom: "1px solid #e5e5e5" }}>
        <div className="shimmer" style={{ height: "12px", width: "28%", marginBottom: "8px" }} />
        <div className="shimmer" style={{ height: "32px", width: "96%", marginBottom: "6px" }} />
        <div className="shimmer" style={{ height: "32px", width: "72%", marginBottom: "12px" }} />
        <div className="shimmer" style={{ height: "11px", width: "50%", marginBottom: "14px" }} />
        <div className="shimmer" style={{ width: "100%", paddingTop: "56.25%", borderRadius: "4px" }} />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ display: "flex", gap: "14px", padding: "16px", borderBottom: "1px solid #e5e5e5" }}>
          <div style={{ flex: 1 }}>
            <div className="shimmer" style={{ height: "11px", width: "26%", marginBottom: "8px" }} />
            <div className="shimmer" style={{ height: "20px", width: "92%", marginBottom: "6px" }} />
            <div className="shimmer" style={{ height: "20px", width: "68%", marginBottom: "8px" }} />
            <div className="shimmer" style={{ height: "15px", width: "80%", marginBottom: "5px" }} />
            <div className="shimmer" style={{ height: "15px", width: "58%", marginBottom: "9px" }} />
            <div className="shimmer" style={{ height: "11px", width: "44%" }} />
          </div>
          <div className="shimmer" style={{ flexShrink: 0, width: "80px", height: "80px", borderRadius: "4px" }} />
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const [visibleSections, setVisibleSections] = useState<typeof SECTIONS>(SECTIONS);
  const [edition, setEdition] = useState<Edition>(() => getCurrentEdition());
  const [activeTab, setActiveTab] = useState<string>("latest");
  const [results, setResults] = useState<Record<string, SectionResult>>(() => initResults(SECTIONS));
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<string>("all");

  const fetchSection = useCallback(async (sectionId: string, ed: Edition) => {
    setResults((prev) => ({
      ...prev,
      [sectionId]: { ...prev[sectionId], state: "loading", error: "" },
    }));
    try {
      const res = await fetch("/api/news", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sectionId, edition: ed }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setResults((prev) => ({
        ...prev,
        [sectionId]: {
          state: "loaded",
          articles: data.articles,
          cached: data.cached,
          fetched_at: data.fetched_at,
          error: "",
        },
      }));
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [sectionId]: {
          ...prev[sectionId],
          state: "error",
          error: err instanceof Error ? err.message : "Unknown error",
        },
      }));
    }
  }, []);

  useEffect(() => {
    // Resolve the in-window tab set on the client (view-time Melbourne date),
    // then fetch only those sections. Keeps the static shell deterministic so
    // the worldcup lifecycle decision isn't frozen into the build.
    const secs = getVisibleSections();
    setVisibleSections(secs);
    secs.forEach((s) => fetchSection(s.id, edition));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setResults(initResults(visibleSections));
    setActiveFilter(null);
    setActiveSubTab("all");
    visibleSections.forEach((s) => fetchSection(s.id, edition));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edition]);

  async function handleRefreshAll() {
    setRefreshing(true);
    setResults(initResults(visibleSections));
    setActiveFilter(null);
    setActiveSubTab("all");
    await Promise.all(visibleSections.map((s) => fetchSection(s.id, edition)));
    setRefreshing(false);
  }

  function selectTab(id: string) {
    setActiveTab(id);
    setActiveFilter(null);
    setActiveSubTab("all");
  }

  const section = visibleSections.find((s) => s.id === activeTab) ?? visibleSections[0];
  const result = results[section.id];

  // NFL and SPORTS render as an editorial markdown brief rather than story
  // cards. BANKING is a brief too, but has its own block below because it
  // stacks the market-cap and Big Four tables above the prose.
  const isBriefTab = section.id === "nfl" || section.id === "sports";

  const allLoaded = visibleSections.every((s) => results[s.id].state !== "loading");
  const loadedCount = visibleSections.filter((s) => results[s.id].state === "loaded").length;

  const uniqueTags = useMemo(() => {
    // Brief-style and panel-style tabs have no per-article tags to pill up.
    const noPills = ["riddles", "banking", "nfl", "sports", "worldcup"];
    if (noPills.includes(section.id) || result.articles.length === 0) return [];
    const tags = result.articles.map((a) => a.tag).filter((t): t is string => Boolean(t));
    return [...new Set(tags)];
  }, [result.articles, section.id]);

  const filteredArticles = useMemo(() => {
    if (!activeFilter) return result.articles;
    return result.articles.filter((a) => a.tag === activeFilter);
  }, [result.articles, activeFilter]);

  // FOOTBALL / SPORTS sub-tabs filter the list by the structured field the
  // summariser attaches (competition / league). "all" (or any section without
  // sub-tabs) passes the list through unchanged.
  const subTabs = SUB_TABS[section.id];
  const subFilteredArticles = useMemo(() => {
    if (!subTabs) return filteredArticles;
    const def = subTabs.find((t) => t.id === activeSubTab) ?? subTabs[0];
    if (!def.field || !def.values) return filteredArticles;
    const { field, values } = def;
    return filteredArticles.filter((a) => {
      const v = a[field];
      return typeof v === "string" && values.includes(v);
    });
  }, [filteredArticles, subTabs, activeSubTab]);

  const formattedTime = result.fetched_at
    ? new Date(result.fetched_at).toLocaleTimeString("en-AU", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <>
      {/* ── Sticky header ───────────────────────────────── */}
      <header style={{
        background: "#000",
        padding: "12px 16px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        position: "sticky",
        top: 0,
        zIndex: 100,
        minHeight: "58px",
      }}>
        <div>
          <div style={{
            fontFamily: "'Playfair Display', serif",
            fontSize: "22px",
            fontWeight: 900,
            color: "#fff",
            letterSpacing: "-0.5px",
            lineHeight: 1.1,
          }}>
            The Daily Brief
          </div>
          <div style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: "9px",
            color: "#888",
            letterSpacing: "0.15em",
            textTransform: "uppercase",
            marginTop: "2px",
          }}>
            Rafa Frías &amp; Family
          </div>
        </div>
        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
          {/* Edition pill — cycles on tap */}
          <button
            onClick={() => setEdition(cycleEdition(edition))}
            style={{
              fontFamily: "'DM Mono', monospace",
              fontSize: "10px",
              letterSpacing: "0.1em",
              padding: "5px 10px",
              background: "rgba(255,255,255,0.15)",
              color: "#fff",
              border: "1px solid #444",
              borderRadius: "4px",
              minHeight: "30px",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {EDITION_LABELS[edition]}
          </button>
          {/* Refresh */}
          <button
            onClick={handleRefreshAll}
            disabled={refreshing || !allLoaded}
            style={{
              fontSize: !allLoaded ? "11px" : "16px",
              fontFamily: !allLoaded ? "var(--font-mono)" : "inherit",
              padding: "5px 10px",
              background: "transparent",
              color: !allLoaded || refreshing ? "#666" : "#fff",
              border: "1px solid #444",
              borderRadius: "4px",
              minHeight: "30px",
              minWidth: "36px",
              cursor: !allLoaded || refreshing ? "default" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{
              display: "inline-block",
              animation: (!allLoaded || refreshing) ? "spin 0.8s linear infinite" : "none",
            }}>
              {!allLoaded ? `${loadedCount}/${visibleSections.length}` : "↻"}
            </span>
          </button>
        </div>
      </header>

      {/* ── Sticky ticker (top: 58) ───────────────────── */}
      <div style={{ position: "sticky", top: "58px", zIndex: 99 }}>
        <TickerStrip />
      </div>

      {/* ── Sticky tab navigation (top: 102) ─────────── */}
      <nav style={{
        display: "flex",
        overflowX: "auto",
        scrollbarWidth: "none",
        background: "#fff",
        borderBottom: "1px solid #e5e5e5",
        position: "sticky",
        top: "102px",
        zIndex: 98,
        WebkitOverflowScrolling: "touch",
      }}>
        {visibleSections.map((s) => (
          <button
            key={s.id}
            onClick={() => selectTab(s.id)}
            style={{
              flexShrink: 0,
              padding: "13px 15px",
              fontSize: "13px",
              fontWeight: 700,
              fontFamily: "var(--font-ui)",
              color: activeTab === s.id ? "#000" : "#aaa",
              borderBottom: activeTab === s.id ? "3px solid #000" : "3px solid transparent",
              borderTop: "none",
              borderLeft: "none",
              borderRight: "none",
              background: "none",
              whiteSpace: "nowrap",
              minHeight: "46px",
              cursor: "pointer",
              letterSpacing: "0.02em",
              WebkitTapHighlightColor: "transparent",
            }}
          >
            {s.label}
          </button>
        ))}
      </nav>

      {/* ── Main content ──────────────────────────────── */}
      <main style={{ minHeight: "100vh", background: "#fff" }}>
        <div style={styles.container} className="page-content">

          {/* Context line */}
          <p style={styles.contextLine}>
            <span>{section.sources}</span>
            {formattedTime && (
              <span style={styles.contextStatus}>
                {" · "}
                <span style={{
                  display: "inline-block",
                  width: "5px",
                  height: "5px",
                  borderRadius: "50%",
                  background: result.cached ? "#16a34a" : "#dc2626",
                  verticalAlign: "middle",
                  marginRight: "3px",
                }} />
                {result.cached ? "cached" : "live"} {formattedTime}
              </span>
            )}
          </p>

          {/* Filter pills */}
          {uniqueTags.length > 0 && (
            <div className="filter-row">
              {uniqueTags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setActiveFilter(activeFilter === tag ? null : tag)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    height: "30px",
                    padding: "0 10px",
                    border: "1px solid",
                    borderColor: activeFilter === tag ? "#000" : "#ddd",
                    borderRadius: "15px",
                    background: activeFilter === tag ? "#000" : "#fff",
                    color: activeFilter === tag ? "#fff" : "#666",
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    letterSpacing: "0.03em",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    WebkitTapHighlightColor: "transparent",
                    minHeight: 0,
                  }}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {/* World Cup — NEWS pane renders live RSS; structured panes pending */}
          {section.id === "worldcup" && (
            <WorldCupPanel articles={result.articles} state={result.state} />
          )}

          {/* Economy — static indicator table, pinned above the stories.
              Deliberately not gated on result.state like BanksTable is: the
              figures are hardcoded, so there is nothing to wait for and the
              table renders while the RSS fetch is still in flight. */}
          {section.id === "economy" && <EconomyTable />}

          {/* Loading skeleton */}
          {(result.state === "idle" || result.state === "loading") &&
            section.id !== "worldcup" && <LoadingSkeleton />}

          {/* Error */}
          {result.state === "error" && section.id !== "worldcup" && (
            <p style={styles.errorMsg}>⚠ {result.error}</p>
          )}

          {/* Riddles & Stories — generated payload rides in articles[0] */}
          {result.state === "loaded" && section.id === "riddles" && result.articles[0]?.riddles_payload && (
            <RiddlesPanel payload={result.articles[0].riddles_payload} />
          )}

          {/* Banking — editorial markdown brief */}
          {result.state === "loaded" && section.id === "banking" && (
            <>
              <BankingMarketCapTable />
              <BigFourHeading />
              <BigFourBankingDashboard />
              <BanksTable />
              <SectionBrief markdown={result.articles[0]?.markdown ?? ""} />
            </>
          )}

          {/* NFL / SPORTS — editorial markdown brief */}
          {result.state === "loaded" && isBriefTab && (
            <SectionBrief markdown={result.articles[0]?.markdown ?? ""} />
          )}

          {/* Articles */}
          {result.state === "loaded" && !isBriefTab && section.id !== "riddles" && section.id !== "banking" && section.id !== "worldcup" && (
            <div style={{ margin: "0 -16px" }}>
              {subTabs && (
                <SubTabNav
                  tabs={subTabs}
                  active={activeSubTab}
                  accent={section.color}
                  onSelect={setActiveSubTab}
                />
              )}
              {subFilteredArticles.length === 0 && (
                <p style={styles.emptyFilter}>
                  {subTabs ? "No stories in this section yet." : "No stories match this filter."}
                </p>
              )}
              {subFilteredArticles[0] && <LeadStory article={subFilteredArticles[0]} />}
              {subFilteredArticles.slice(1).map((article, i) => (
                <StoryRow key={i} article={article} />
              ))}
            </div>
          )}

          {/* Archive link */}
          <div style={styles.archiveRow}>
            <Link href="/history" style={styles.archiveLink}>Archive →</Link>
          </div>

        </div>
      </main>
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    maxWidth: "820px",
    margin: "0 auto",
    padding: "0 16px",
  },
  contextLine: {
    fontFamily: "var(--font-mono)",
    fontSize: "11px",
    color: "#888",
    fontStyle: "italic",
    letterSpacing: "0.03em",
    padding: "10px 0 6px",
  },
  contextStatus: {
    fontStyle: "normal",
  },
  errorMsg: {
    fontFamily: "var(--font-mono)",
    fontSize: "13px",
    color: "#dc2626",
    padding: "24px 0",
    letterSpacing: "0.04em",
  },
  emptyFilter: {
    fontFamily: "var(--font-mono)",
    fontSize: "11px",
    color: "#888",
    padding: "20px 16px",
    letterSpacing: "0.04em",
  },
  archiveRow: {
    padding: "24px 0 8px",
    display: "flex",
    justifyContent: "flex-end",
  },
  archiveLink: {
    fontFamily: "var(--font-mono)",
    fontSize: "11px",
    color: "#888",
    textDecoration: "none",
    letterSpacing: "0.04em",
  },
};
