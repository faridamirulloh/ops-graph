export function formatDowntime(startedAt: string, currentAt: string) {
  const minutes = Math.max(0, Math.floor((Date.parse(currentAt) - Date.parse(startedAt)) / 60_000));
  if (minutes < 1) return "<1m";

  return [
    [Math.floor(minutes / 1_440), "d"],
    [Math.floor((minutes % 1_440) / 60), "h"],
    [minutes % 60, "m"],
  ].filter(([value]) => value).map(([value, unit]) => `${value}${unit}`).join(" ");
}
