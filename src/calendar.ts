import { DateTime } from "luxon";
export const calendar = { zone: "", sunday: false, hour24: false };
export function configureCalendar(options: typeof calendar) {
  calendar.zone = options.zone;
  calendar.sunday = options.sunday;
  calendar.hour24 = options.hour24;
}
export const zoned = (ms: number) =>
  DateTime.fromMillis(ms, { zone: calendar.zone || "local" });
export const parseLocal = (s: string) =>
  DateTime.fromISO(s, { zone: calendar.zone || "local" }).toMillis();
export const dateOptions = () => ({ timeZone: calendar.zone || undefined });
export const dayIndex = (ms: number) =>
  (zoned(ms).weekday + (calendar.sunday ? 0 : 6)) % 7;
