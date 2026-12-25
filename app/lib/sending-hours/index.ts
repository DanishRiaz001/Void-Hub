import { defaultTimeZone } from "./time-zones";

export { buyerTimeZone, defaultTimeZone, type BuyerPlace } from "./time-zones";

const opensAt = 9;
const closesAt = 16;
const dayMs = 24 * 60 * 60 * 1000;

const formats = new Map<string, Intl.DateTimeFormat>();

function formatFor(timeZone: string | null | undefined): Intl.DateTimeFormat {
  const zone = timeZone?.trim() || defaultTimeZone;
  const cached = formats.get(zone);
  if (cached) return cached;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    });
  } catch {
    return formatFor(defaultTimeZone);
  }
  formats.set(zone, format);
  return format;
}

// The clock on the buyer's wall, held in the UTC fields of a Date.
function wallClock(at: Date, format: Intl.DateTimeFormat): Date {
  const parts = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, at.getUTCMilliseconds()),
  );
}

function momentOf(wall: Date, format: Intl.DateTimeFormat): Date {
  const offsetAt = (time: number) => wallClock(new Date(time), format).getTime() - time;
  const target = wall.getTime();
  const candidates = [target - offsetAt(target - dayMs), target - offsetAt(target + dayMs)].sort((a, b) => a - b);
  const exact = candidates.find((time) => time + offsetAt(time) === target);
  return new Date(exact ?? candidates[1]);
}

function isOpen(wall: Date): boolean {
  const day = wall.getUTCDay();
  return day >= 1 && day <= 5 && wall.getUTCHours() >= opensAt && wall.getUTCHours() < closesAt;
}

export function isWithinSendingHours(at: Date, timeZone?: string | null): boolean {
  return isOpen(wallClock(at, formatFor(timeZone)));
}

export function nextSendingTime(from: Date, timeZone?: string | null): Date {
  const format = formatFor(timeZone);
  const wall = wallClock(from, format);
  if (isOpen(wall)) return new Date(from);
  const opening = new Date(wall);
  opening.setUTCHours(opensAt, 0, 0, 0);
  while (opening <= wall || !isOpen(opening)) opening.setUTCDate(opening.getUTCDate() + 1);
  return momentOf(opening, format);
}

export type FollowUp = { step: 2 | 3; day: 3 | 7; sendAfter: Date };

export function followUpTimes(sentAt: Date, timeZone?: string | null): [FollowUp, FollowUp] {
  const format = formatFor(timeZone);
  const daysLater = (days: number) => {
    const wall = wallClock(sentAt, format);
    wall.setUTCDate(wall.getUTCDate() + days);
    return nextSendingTime(momentOf(wall, format), timeZone);
  };
  return [
    { step: 2, day: 3, sendAfter: daysLater(3) },
    { step: 3, day: 7, sendAfter: daysLater(7) },
  ];
}
