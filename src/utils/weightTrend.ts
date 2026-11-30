import type { WeightEntry } from '../types/workout';

export function localWeightDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export const weightDay = (entry: WeightEntry) =>
  entry.localDate || localWeightDate(new Date(entry.date));

function shiftDay(day: string, offset: number): string {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function dailyWeights(entries: readonly WeightEntry[], unit: WeightEntry['unit']) {
  const latestByDay = new Map<string, WeightEntry>();
  for (const entry of entries) {
    const day = weightDay(entry);
    const existing = latestByDay.get(day);
    if (!existing || Date.parse(entry.date) > Date.parse(existing.date)) {
      latestByDay.set(day, entry);
    }
  }

  return new Map(Array.from(latestByDay, ([day, entry]) => {
    const poundsPerKg = 2.2046226218;
    const weight = entry.unit === unit ? entry.weight
      : unit === 'lbs' ? entry.weight * poundsPerKg : entry.weight / poundsPerKg;
    return [day, weight] as const;
  }));
}

export function weeklyWeightTrend(weights: ReadonlyMap<string, number>, today: string) {
  const dates = Array.from({ length: 7 }, (_, index) => shiftDay(today, index - 6));
  const summarize = (days: string[]) => {
    const values = days.flatMap(day => {
      const weight = weights.get(day);
      return weight === undefined ? [] : [weight];
    });
    return {
      count: values.length,
      average: values.length ? values.reduce((sum, weight) => sum + weight, 0) / values.length : null,
    };
  };

  const current = summarize(dates);
  const previous = summarize(dates.map(day => shiftDay(day, -7)));
  // Require several measured days in each window before labeling a change.
  const change = current.count >= 3 && previous.count >= 3 && current.average !== null && previous.average !== null
    ? current.average - previous.average
    : null;
  return { dates, current, previous, change };
}
