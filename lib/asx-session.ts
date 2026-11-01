/**
 * Is the ASX in a normal trading session right now? Mon-Fri, 10:00-16:00 in
 * Sydney.
 *
 * This exists because a bid/ask midpoint is NOT evidence of live trading: the
 * resting quotes stay in the book all weekend, so `priceBid`/`priceAsk` are
 * non-null at 16:00 on a Sunday and their midpoint drifts away from Friday's
 * close. Both banking routes used midpoint-presence as their liveness test,
 * which manufactured a day move out of that drift — Westpac showed -0.70% on
 * a day the market never opened.
 *
 * Deliberately ignores public holidays: this is a guard against printing stale
 * quotes as live, and a holiday only makes it conservative (we show the
 * previous close, which is correct), never wrong in the dangerous direction.
 */
export function isAsxSessionOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";

  const weekday = get("weekday");
  if (weekday === "Sat" || weekday === "Sun") return false;

  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= 10 * 60 && minutes < 16 * 60;
}
