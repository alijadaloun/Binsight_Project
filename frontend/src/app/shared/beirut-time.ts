// Bins and cameras are in Amchit: "today" and "hour of day" are Beirut time, whatever the viewer's clock says.
const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Beirut', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export interface BeirutParts { day: string; hour: number; minute: number }

export function beirutParts(value: string | Date): BeirutParts {
  const map: Record<string, string> = {};
  for (const part of parts.formatToParts(new Date(value))) map[part.type] = part.value;
  return { day: `${map['year']}-${map['month']}-${map['day']}`, hour: Number(map['hour']), minute: Number(map['minute']) };
}

/** The last `count` Beirut calendar days as YYYY-MM-DD, oldest first, ending today. */
export function lastBeirutDays(count: number, now = new Date()): string[] {
  const days: string[] = [];
  for (let offset = count - 1; offset >= 0; offset--) {
    days.push(beirutParts(new Date(now.getTime() - offset * 86_400_000)).day);
  }
  return [...new Set(days)];
}
