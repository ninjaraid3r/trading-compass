import { easternDateIso, easternParts } from "./eastern-time";

/** CME month codes. The quote is 100 minus the average effective funds rate for that month, in percent. */
const MONTH_CODES = ["F", "G", "H", "J", "K", "M", "N", "Q", "U", "V", "X", "Z"] as const;

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/**
 * Announcement days from the Federal Reserve FOMC calendar
 * (federalreserve.gov/monetarypolicy/fomccalendars.htm), 2026–2027.
 * The new rate is treated as effective the calendar day after this date.
 */
export const FOMC_MEETINGS: { year: number; month: number; day: number }[] = [
  { year: 2026, month: 1, day: 28 },
  { year: 2026, month: 3, day: 18 },
  { year: 2026, month: 4, day: 29 },
  { year: 2026, month: 6, day: 17 },
  { year: 2026, month: 7, day: 29 },
  { year: 2026, month: 9, day: 16 },
  { year: 2026, month: 10, day: 28 },
  { year: 2026, month: 12, day: 9 },
  { year: 2027, month: 1, day: 27 },
  { year: 2027, month: 3, day: 17 },
  { year: 2027, month: 4, day: 28 },
  { year: 2027, month: 6, day: 9 },
  { year: 2027, month: 7, day: 28 },
  { year: 2027, month: 9, day: 15 },
  { year: 2027, month: 10, day: 27 },
  { year: 2027, month: 11, day: 17 },
];

export type FundsContract = {
  symbol: string;
  year: number;
  month: number;
  price: number;
  impliedRate: number;
  quotedAt: string | null;
};

export type MeetingLean = {
  meeting: string;
  meetingLabel: string;
  meetingSymbol: string;
  postSymbol: string;
  meetingMonthRate: number;
  daysAfter: number;
  beforeRate: number;
  afterRate: number;
  moveBps: number;
  lean: "cut" | "hold" | "hike";
  /** Share of one 25 bp step, signed. Absent when the move is larger than a step and a half. */
  stepShare: number | null;
  /** Gauge position, -100 (full cut step) to +100 (full hike step). */
  score: number;
};

export type FedReading = {
  contracts: FundsContract[];
  meeting: { year: number; month: number; day: number } | null;
  lean: MeetingLean | null;
  quotedAt: string | null;
};

const HOLD_BAND_BPS = 8;
const ONE_STEP_BPS = 25;
const STEP_CAP_BPS = 37.5;

export function fedFundsSymbol(year: number, month: number): string {
  const code = MONTH_CODES[month - 1];
  if (!code) throw new Error(`month ${month} is not a futures month`);
  return `ZQ${code}${String(year % 100).padStart(2, "0")}.CBT`;
}

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1] ?? "Month"} ${year}`;
}

/** Symbols from the previous month through the next nine, so a still-listed front contract is included. */
export function upcomingFedSymbols(now: Date, extra = 9): { year: number; month: number; symbol: string }[] {
  const parts = easternParts(now);
  let year = parts.month === 1 ? parts.year - 1 : parts.year;
  let month = parts.month === 1 ? 12 : parts.month - 1;
  const out: { year: number; month: number; symbol: string }[] = [];
  for (let index = 0; index < extra + 1; index += 1) {
    out.push({ year, month, symbol: fedFundsSymbol(year, month) });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

/** 100 minus the futures price. Quotes outside 50–100 are not a funds rate. */
export function impliedFundsRate(price: number): number | null {
  if (!Number.isFinite(price) || price <= 50 || price >= 100) return null;
  return Math.round((100 - price) * 1e6) / 1e6;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function nextFomcMeeting(now: Date, meetings = FOMC_MEETINGS) {
  const today = easternDateIso(now);
  return meetings.find((meeting) => isoDate(meeting.year, meeting.month, meeting.day) >= today) ?? null;
}

function addMonths(year: number, month: number, count: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + count;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** First later month with no FOMC meeting, at most two months ahead. */
export function cleanPostContract(contracts: FundsContract[], meeting: { year: number; month: number }): FundsContract | null {
  for (let step = 1; step <= 2; step += 1) {
    const next = addMonths(meeting.year, meeting.month, step);
    if (FOMC_MEETINGS.some((item) => item.year === next.year && item.month === next.month)) return null;
    const found = contracts.find((contract) => contract.year === next.year && contract.month === next.month);
    if (found) return found;
  }
  return null;
}

export function leanFromMove(moveBps: number): "cut" | "hold" | "hike" {
  if (moveBps <= -HOLD_BAND_BPS) return "cut";
  if (moveBps >= HOLD_BAND_BPS) return "hike";
  return "hold";
}

export function gaugeScore(moveBps: number): number {
  return Math.max(-100, Math.min(100, (moveBps / ONE_STEP_BPS) * 100));
}

/**
 * The meeting-month futures price is the day-weighted average of the pre-announcement
 * rate and the rate that holds through the next clean month. The new rate starts the day after `announcementDay`.
 */
export function solveMeetingMove(input: {
  year: number;
  month: number;
  announcementDay: number;
  meetingMonthRate: number;
  postMeetingRate: number;
}): { beforeRate: number; afterRate: number; moveBps: number } | null {
  const days = daysInMonth(input.year, input.month);
  if (input.announcementDay < 1 || input.announcementDay > days) return null;
  const daysNew = days - input.announcementDay;
  const daysOld = input.announcementDay;
  if (![input.meetingMonthRate, input.postMeetingRate].every((rate) => rate > 0 && rate < 25)) return null;
  const before = daysNew === 0
    ? input.meetingMonthRate
    : (input.meetingMonthRate * days - daysNew * input.postMeetingRate) / daysOld;
  if (!Number.isFinite(before) || before <= 0 || before >= 25) return null;
  return { beforeRate: before, afterRate: input.postMeetingRate, moveBps: (input.postMeetingRate - before) * 100 };
}

export function readingFromContracts(contracts: FundsContract[], now: Date): FedReading {
  const sorted = contracts.slice().sort((a, b) => a.year - b.year || a.month - b.month);
  const meeting = nextFomcMeeting(now);
  const meetingContract = meeting ? sorted.find((contract) => contract.year === meeting.year && contract.month === meeting.month) : undefined;
  const post = meeting ? cleanPostContract(sorted, meeting) : null;
  let lean: MeetingLean | null = null;
  if (meeting && meetingContract && post) {
    const solved = solveMeetingMove({
      year: meeting.year,
      month: meeting.month,
      announcementDay: meeting.day,
      meetingMonthRate: meetingContract.impliedRate,
      postMeetingRate: post.impliedRate,
    });
    if (solved) {
      lean = {
        meeting: isoDate(meeting.year, meeting.month, meeting.day),
        meetingLabel: `${MONTH_NAMES[meeting.month - 1]} ${meeting.day}, ${meeting.year}`,
        meetingSymbol: meetingContract.symbol,
        postSymbol: post.symbol,
        meetingMonthRate: meetingContract.impliedRate,
        daysAfter: daysInMonth(meeting.year, meeting.month) - meeting.day,
        beforeRate: solved.beforeRate,
        afterRate: solved.afterRate,
        moveBps: solved.moveBps,
        lean: leanFromMove(solved.moveBps),
        stepShare: Math.abs(solved.moveBps) > STEP_CAP_BPS ? null : solved.moveBps / ONE_STEP_BPS,
        score: gaugeScore(solved.moveBps),
      };
    }
  }
  const quotedAt = sorted.map((contract) => contract.quotedAt).filter((time): time is string => Boolean(time)).sort().at(-1) ?? null;
  return { contracts: sorted, meeting, lean, quotedAt };
}

export function contractFromYahooChart(symbol: string, payload: unknown): FundsContract | null {
  if (payload == null || typeof payload !== "object") return null;
  const meta = (payload as { chart?: { result?: { meta?: Record<string, unknown> }[] } }).chart?.result?.[0]?.meta;
  if (!meta) return null;
  const price = meta["regularMarketPrice"];
  if (typeof price !== "number") return null;
  const impliedRate = impliedFundsRate(price);
  const match = /^ZQ([FGHJKMNQUVXZ])(\d{2})\.CBT$/i.exec(symbol);
  if (impliedRate == null || !match) return null;
  const month = MONTH_CODES.indexOf(match[1]!.toUpperCase() as (typeof MONTH_CODES)[number]) + 1;
  const year = 2000 + Number(match[2]);
  const time = meta["regularMarketTime"];
  return {
    symbol,
    year,
    month,
    price,
    impliedRate,
    quotedAt: typeof time === "number" && Number.isFinite(time) ? new Date(time * 1000).toISOString() : null,
  };
}
