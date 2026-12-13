import { DEFAULT_TIMEZONE } from './constants';

export interface LocalMidnightWindow {
  sessionDay: string;
  msUntilMidnight: number;
  nextMidnightEpochSec: number;
  nextMidnightIso: string;
}

function getTimeZoneParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(hour),
    minute: Number(map.minute),
    second: Number(map.second),
    sessionDay: `${map.year}-${map.month}-${map.day}`,
  };
}

/**
 * Calcula la fecha calendario local (YYYY-MM-DD) y los segundos exactos
 * hasta las 00:00:00 del dia siguiente en la zona horaria configurada (America/Lima).
 */
export function getLocalDayAndNextMidnight(
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): LocalMidnightWindow {
  const current = getTimeZoneParts(now, timeZone);
  const currentDay = current.sessionDay;

  // Avance por saltos de 1 hora + ajuste fino para no depender de offsets fijos en ninguna TZ.
  let probeMs = now.getTime();
  const baseSecondsToday = current.hour * 3600 + current.minute * 60 + current.second;
  const approxRemainingMs = Math.max(1000, (86400 - baseSecondsToday) * 1000 - now.getMilliseconds());
  probeMs += approxRemainingMs;

  // Ajuste fino para garantizar exactamente el primer milisegundo del dia siguiente.
  let probeParts = getTimeZoneParts(new Date(probeMs), timeZone);
  while (probeParts.sessionDay === currentDay) {
    probeMs += 1000;
    probeParts = getTimeZoneParts(new Date(probeMs), timeZone);
  }
  while (probeMs - 1000 > now.getTime() && getTimeZoneParts(new Date(probeMs - 1000), timeZone).sessionDay !== currentDay) {
    probeMs -= 1000;
  }

  const alignedSec = Math.floor(probeMs / 1000);
  const nextMidnightDate = new Date(alignedSec * 1000);

  return {
    sessionDay: currentDay,
    msUntilMidnight: Math.max(1000, alignedSec * 1000 - now.getTime()),
    nextMidnightEpochSec: alignedSec,
    nextMidnightIso: nextMidnightDate.toISOString(),
  };
}
