/**
 * "Are we open right now?" — evaluated in the branch's own timezone.
 *
 * Extracted from the public menu route so the branch settings screen, the guest menu and the guest
 * session screen cannot disagree about whether the restaurant is serving.
 */
export interface OperatingHoursDay {
  dayOfWeek: number;
  isClosed: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

export function isOpenNowFor(hours: OperatingHoursDay[], timezone: string): boolean {
  if (hours.length === 0) return false;

  let now = new Date();
  try {
    now = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
  } catch {
    // An unknown timezone falls back to UTC rather than failing the page.
  }

  const day = hours.find((entry) => entry.dayOfWeek === now.getDay());
  if (!day || day.isClosed || !day.opensAt || !day.closesAt) return false;

  const minutes = now.getHours() * 60 + now.getMinutes();
  const [openHour, openMinute] = day.opensAt.split(':').map(Number);
  const [closeHour, closeMinute] = day.closesAt.split(':').map(Number);
  return minutes >= openHour! * 60 + openMinute! && minutes < closeHour! * 60 + closeMinute!;
}
