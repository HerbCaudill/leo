/** Format epoch milliseconds as `YYYY-MM-DD HH:MM` in the briefing time zone. */
export function createTimeFormatter(
  /** IANA time zone for transcript timestamps. */
  timeZone: string,
): (epochMs: number) => string {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
  return epochMs => format.format(new Date(epochMs))
}
