"use client";

import { useEffect, useState } from "react";

/**
 * The single Big Four table.
 *
 * Replaces three overlapping tables — a market-cap table, a hand-maintained
 * analyst table and a five-tab dashboard. Only the market columns were ever
 * live; the analyst targets, ratings and fundamentals were hardcoded and had
 * drifted over a month stale (CBA was still shown at A$152.43 against a live
 * ~A$157). Every column here comes from a live endpoint, so nothing on screen
 * can go stale or disagree with the brief below it.
 *
 * YTD is deliberately absent: the upstream returns null for it on every bank,
 * so the column would always have been empty. The 52-week range carries real
 * data and takes its place.
 */

type MarketCapRow = {
  ticker: string;
  name: string;
  price: number | null;
  change: number | null;
  changePct: number | null;
  marketCap: number | null;
};

type MarketDataRow = {
  ticker: string;
  price: number | null;
  changePct: number | null;
  high52w: number | null;
  low52w: number | null;
  pe: number | null;
  dividendYield: number | null;
  pricedAt: "live" | "previous-close" | null;
  sourcesAgree: boolean | null;
};

type Row = {
  ticker: string;
  name: string;
  price: number | null;
  changePct: number | null;
  marketCap: number | null;
  pe: number | null;
  dividendYield: number | null;
  high52w: number | null;
  low52w: number | null;
  pricedAt: "live" | "previous-close" | null;
  sourcesAgree: boolean | null;
};

const TICKERS = ["CBA.AX", "ANZ.AX", "NAB.AX", "WBC.AX"] as const;

/** Fallback names, used only if the market-cap endpoint is the one that fails. */
const NAMES: Record<string, string> = {
  "CBA.AX": "Commonwealth Bank",
  "ANZ.AX": "ANZ Group",
  "NAB.AX": "NAB",
  "WBC.AX": "Westpac",
};

const MONO =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const UP = "#15803d";
const DOWN = "#dc2626";

const fmtPrice = (v: number | null): string =>
  v === null || !Number.isFinite(v) ? "—" : v.toFixed(2);

/** $267b — billions, no decimals. */
const fmtMarketCap = (v: number | null): string =>
  v === null || !Number.isFinite(v) ? "—" : `$${Math.round(v / 1_000_000_000)}b`;

const fmtMultiple = (v: number | null): string =>
  v === null || !Number.isFinite(v) ? "—" : `${v.toFixed(1)}×`;

const fmtPct = (v: number | null): string =>
  v === null || !Number.isFinite(v) ? "—" : `${v.toFixed(2)}%`;

const fmtRange = (lo: number | null, hi: number | null): string =>
  lo === null || hi === null || !Number.isFinite(lo) || !Number.isFinite(hi)
    ? "—"
    : `${lo.toFixed(2)}–${hi.toFixed(2)}`;

/** Zone abbreviation is derived, not hardcoded: Melbourne is AEDT in summer. */
function asAtLabel(d: Date): string {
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
      .find((p) => p.type === "timeZoneName")?.value ?? "AEST";
  return `As at ${time} ${zone} · ASX · not financial advice`;
}

/**
 * Footer label. Outside a trading session the figures are the previous close,
 * and saying "As at <now>" over them reads as live data — the editorial
 * accuracy gate requires stale figures to be flagged inline, not just implied
 * by a null day move.
 */
function sourceLabel(d: Date, rows: readonly Row[]): string {
  const pricedAt = rows[0]?.pricedAt ?? null;
  const base =
    pricedAt === "previous-close"
      ? asAtLabel(d).replace(" · ASX · ", " · ASX, at last close · ")
      : asAtLabel(d);

  // Accuracy gate: a figure the two sources disagree on is shown but must not
  // read as confirmed.
  const unconfirmed = rows
    .filter((r) => r.sourcesAgree === false)
    .map((r) => r.ticker.replace(".AX", ""));

  return unconfirmed.length === 0
    ? base
    : `${base} · unconfirmed across sources: ${unconfirmed.join(", ")}`;
}

const th: React.CSSProperties = {
  padding: "7px 10px",
  textAlign: "left",
  fontSize: 10,
  fontWeight: 600,
  color: "#fff",
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  whiteSpace: "nowrap",
};
const thNum: React.CSSProperties = { ...th, textAlign: "right" };

const td: React.CSSProperties = {
  padding: "9px 10px",
  fontSize: 13,
  color: "#111",
  whiteSpace: "nowrap",
};
const tdNum: React.CSSProperties = {
  ...td,
  textAlign: "right",
  fontFamily: MONO,
  fontSize: 12,
};

function Bar({ w, right }: { w: number; right?: boolean }) {
  return (
    <span
      style={{
        display: "inline-block",
        width: w,
        height: 10,
        borderRadius: 2,
        background: "#eee",
        verticalAlign: "middle",
        marginLeft: right ? "auto" : undefined,
      }}
    />
  );
}

export default function BigFourTable() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [asAt, setAsAt] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;

    // Both endpoints are independently optional: either one failing degrades
    // its own columns to em dashes rather than emptying the table.
    Promise.allSettled([
      fetch("/api/banking/market-cap").then((r) => r.json()),
      fetch("/api/banking/market-data").then((r) => r.json()),
    ])
      .then(([capRes, dataRes]) => {
        if (cancelled) return;

        const caps: MarketCapRow[] =
          capRes.status === "fulfilled" && Array.isArray(capRes.value) ? capRes.value : [];
        const data: MarketDataRow[] =
          dataRes.status === "fulfilled" && Array.isArray(dataRes.value) ? dataRes.value : [];

        if (caps.length === 0 && data.length === 0) {
          setRows([]);
          return;
        }

        const capBy = new Map(caps.map((c) => [c.ticker, c]));
        const dataBy = new Map(data.map((d) => [d.ticker, d]));

        setRows(
          TICKERS.map((ticker) => {
            const c = capBy.get(ticker);
            const d = dataBy.get(ticker);
            return {
              ticker,
              name: c?.name ?? NAMES[ticker] ?? ticker,
              // market-data is the same source the banking brief reads, so
              // prefer it and let market-cap fill in only when it is absent.
              price: d?.price ?? c?.price ?? null,
              // market-data nulls changePct deliberately when the price is
              // not live, so `??` must not reach past it to market-cap: that
              // would reinstate exactly the stale day move this guards.
              changePct: d ? d.changePct : c?.changePct ?? null,
              marketCap: c?.marketCap ?? null,
              pe: d?.pe ?? null,
              dividendYield: d?.dividendYield ?? null,
              high52w: d?.high52w ?? null,
              low52w: d?.low52w ?? null,
              pricedAt: d?.pricedAt ?? null,
              sourcesAgree: d?.sourcesAgree ?? null,
            };
          })
        );
        setAsAt(new Date());
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const skeleton = rows === null;
  const display: Row[] = skeleton
    ? TICKERS.map((ticker) => ({
        ticker,
        name: "",
        price: null,
        changePct: null,
        marketCap: null,
        pe: null,
        dividendYield: null,
        high52w: null,
        low52w: null,
        pricedAt: null,
        sourcesAgree: null,
      }))
    : rows;

  if (!skeleton && display.length === 0) {
    return (
      <div
        style={{
          margin: "16px 0",
          padding: "10px 12px",
          border: "1px solid #e5e5e5",
          borderRadius: 6,
          fontSize: 12,
          color: "#888",
        }}
      >
        Big Four market data unavailable.
      </div>
    );
  }

  return (
    <div style={{ margin: "16px 0" }}>
      <div
        style={{
          border: "1px solid #e5e5e5",
          borderRadius: 6,
          overflow: "hidden",
          background: "#fff",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", background: "#fff" }}>
            <thead>
              <tr style={{ background: "#000" }}>
                <th style={th}>Bank</th>
                <th style={th}>ASX</th>
                <th style={thNum}>Price</th>
                <th style={thNum}>Day</th>
                <th style={thNum}>Mkt Cap</th>
                <th style={thNum}>P/E (TTM)</th>
                <th style={thNum}>Yield</th>
                <th style={thNum}>52W Range</th>
              </tr>
            </thead>
            <tbody>
              {display.map((b, i) => {
                const last = i === display.length - 1;
                const pct = b.changePct;
                const up = typeof pct === "number" && pct >= 0;
                const colour = typeof pct === "number" ? (up ? UP : DOWN) : "#888";
                return (
                  <tr
                    key={b.ticker}
                    style={{ borderBottom: last ? "none" : "1px solid #f0f0f0" }}
                  >
                    <td style={{ ...td, fontWeight: 600 }}>
                      {skeleton ? <Bar w={118} /> : b.name}
                    </td>
                    <td style={{ ...td, fontFamily: MONO, fontSize: 12, color: "#555" }}>
                      {skeleton ? <Bar w={34} /> : b.ticker.replace(".AX", "")}
                    </td>
                    <td style={tdNum}>
                      {skeleton ? <Bar w={52} right /> : fmtPrice(b.price)}
                    </td>
                    <td style={{ ...tdNum, color: colour, fontWeight: 600 }}>
                      {skeleton ? (
                        <Bar w={58} right />
                      ) : typeof pct === "number" ? (
                        `${up ? "▲" : "▼"} ${Math.abs(pct).toFixed(2)}%`
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={tdNum}>
                      {skeleton ? <Bar w={44} right /> : fmtMarketCap(b.marketCap)}
                    </td>
                    <td style={tdNum}>
                      {skeleton ? <Bar w={34} right /> : fmtMultiple(b.pe)}
                    </td>
                    <td style={tdNum}>
                      {skeleton ? <Bar w={40} right /> : fmtPct(b.dividendYield)}
                    </td>
                    <td style={tdNum}>
                      {skeleton ? <Bar w={82} right /> : fmtRange(b.low52w, b.high52w)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ marginTop: 5, fontSize: 10, color: "#999" }}>
        {skeleton || !asAt
          ? "Loading ASX prices…"
          : sourceLabel(asAt, display)}
      </div>
    </div>
  );
}
