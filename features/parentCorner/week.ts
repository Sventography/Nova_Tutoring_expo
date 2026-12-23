// Weekly progress uses the same Eastern clock as streaks.

export const PROGRESS_TIME_ZONE = "America/New_York";

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: string;
};

export function zonedParts(date: Date, timeZone = PROGRESS_TIME_ZONE): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  }).formatToParts(date);
  const read = (type: string) => parts.find(part => part.type === type)?.value || "";
  return {
    year: Number(read("year")),
    month: Number(read("month")),
    day: Number(read("day")),
    hour: Number(read("hour") === "24" ? "0" : read("hour")),
    minute: Number(read("minute")),
    second: Number(read("second")),
    weekday: read("weekday"),
  };
}

export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, second: number, timeZone = PROGRESS_TIME_ZONE): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const asZoned = zonedParts(new Date(utcGuess), timeZone);
  const zonedAsUtc = Date.UTC(asZoned.year, asZoned.month - 1, asZoned.day, asZoned.hour, asZoned.minute, asZoned.second);
  const corrected = new Date(utcGuess - (zonedAsUtc - utcGuess));
  const check = zonedParts(corrected, timeZone);
  if (check.hour !== hour || check.day !== day) {
    const secondPass = zonedParts(corrected, timeZone);
    const secondAsUtc = Date.UTC(secondPass.year, secondPass.month - 1, secondPass.day, secondPass.hour, secondPass.minute, secondPass.second);
    return new Date(corrected.getTime() - (secondAsUtc - corrected.getTime()));
  }
  return corrected;
}

export function dateKey(parts: Pick<ZonedParts, "year" | "month" | "day">): string {
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type ProgressWeek = {
  timeZone: string;
  start: Date;
  end: Date;
  startKey: string;
  endKey: string;
  todayKey: string;
  yesterdayKey: string;
};

export function progressWeek(now: Date, timeZone = PROGRESS_TIME_ZONE): ProgressWeek {
  const parts = zonedParts(now, timeZone);
  const today = dateKey(parts);
  const index = WEEKDAYS.indexOf(parts.weekday);
  const monday = zonedTimeToUtc(parts.year, parts.month, parts.day - (index < 0 ? 0 : index), 0, 0, 0, timeZone);
  const mondayParts = zonedParts(monday, timeZone);
  const nextMonday = zonedTimeToUtc(mondayParts.year, mondayParts.month, mondayParts.day + 7, 0, 0, 0, timeZone);
  const sunday = zonedTimeToUtc(mondayParts.year, mondayParts.month, mondayParts.day + 6, 0, 0, 0, timeZone);
  const yesterday = zonedTimeToUtc(parts.year, parts.month, parts.day - 1, 12, 0, 0, timeZone);
  return {
    timeZone,
    start: monday,
    end: nextMonday,
    startKey: dateKey(mondayParts),
    endKey: dateKey(zonedParts(sunday, timeZone)),
    todayKey: today,
    yesterdayKey: dateKey(zonedParts(yesterday, timeZone)),
  };
}

export function inWeek(isoOrKey: string, week: ProgressWeek): boolean {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrKey)) return isoOrKey >= week.startKey && isoOrKey <= week.endKey;
  const time = Date.parse(isoOrKey);
  return !Number.isNaN(time) && time >= week.start.getTime() && time < week.end.getTime();
}
