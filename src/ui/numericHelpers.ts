export function getDecimalPlaces(step: number): number {
  const str = step.toString();
  const dot = str.indexOf('.');
  return dot === -1 ? 0 : str.length - dot - 1;
}

export function roundToStep(val: number, step: number): number {
  const inv = 1 / step;
  return Math.round(val * inv) / inv;
}
