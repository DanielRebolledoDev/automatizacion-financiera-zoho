import { getChileTodayDate } from '../../common/utils/debt-due-date.util';

const DAY = 86_400_000;
export type WindowDays = 7 | 30 | 90;
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// Las consultas usan DATE civil, mientras que paidAt es un instante UTC.
// Buscar el primer minuto del día chileno contempla el cambio de hora,
// incluso cuando el día empieza a la 01:00 y no existe la medianoche.
function startInSantiago(civil: Date) {
  const target = civil.getTime();
  let low = target - DAY,
    high = target + DAY;
  while (high - low > 60_000) {
    const middle = low + Math.floor((high - low) / 120_000) * 60_000;
    if (getChileTodayDate(new Date(middle)).getTime() >= target) high = middle;
    else low = middle;
  }
  return new Date(high);
}

export function adminPeriod(days: WindowDays, now: Date) {
  const last = getChileTodayDate(now);
  const first = new Date(last.getTime() - (days - 1) * DAY);
  return {
    first,
    last,
    since: startInSantiago(first),
    days: Array.from({ length: days }, (_, i) =>
      isoDay(new Date(first.getTime() + i * DAY)),
    ),
  };
}
