import type { ISODate } from '@/domain/types';

const addDays = (d: ISODate, n: number): ISODate =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function newYorkClose(day: ISODate): number {
  const summer = Date.parse(`${day}T20:00:00Z`);
  const hour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(summer);
  return Number(hour) === 16 ? summer : summer + 3_600_000;
}

export const liveCloseAt = (monday: ISODate, now: number): number => Math.min(now, newYorkClose(addDays(monday, 4)));

export function endOfDayCloseAt(monday: ISODate, todayNY: ISODate): number {
  const friday = addDays(monday, 4);
  const served = addDays(todayNY, -1);
  return newYorkClose(friday < served ? friday : served);
}
