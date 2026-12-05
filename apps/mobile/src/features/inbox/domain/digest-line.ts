import { fmt } from '@/i18n';
import { deviceClock } from '@/lib/device-clock';

import { IS } from '../strings';

/** 'HH:mm' → "8:00 AM" / "08:00" in the device's 12/24-hour format. Null for a bad value. */
export function clockLabel(time: string | null | undefined, uses24h: boolean): string | null {
  const m = typeof time === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time) : null;
  if (!m) return null;
  const h = Number(m[1]);
  if (uses24h) return `${m[1]}:${m[2]}`;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Daily summary Inbox meta line (12A.15): "Daily summary · 8:00 AM". */
export function digestMetaLine(time: string | null | undefined, uses24h = deviceClock().uses24h) {
  const label = clockLabel(time, uses24h);
  return label ? fmt(IS.digestMeta, { time: label }) : IS.digestMetaNoTime;
}
