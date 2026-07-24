import dayjs from "dayjs";

export function computeMaxDrawdown(values: number[]) {
  if (values.length < 2) return 0;

  let peak = values[0];
  let maxDD = 0;

  values.forEach((value) => {
    peak = Math.max(peak, value);
    const dd = (peak - value) / peak;
    maxDD = Math.max(maxDD, dd);
  });

  return Number((maxDD * 100).toFixed(2));
}

export function computeSharpeRatio(returns: number[], riskFreeRate = 0.02) {
  if (returns.length < 2) return 0;

  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((acc, value) => acc + (value - mean) ** 2, 0) / (returns.length - 1);
  const std = Math.sqrt(variance);

  if (std === 0) return 0;
  return Number((((mean - riskFreeRate / 252) / std) * Math.sqrt(252)).toFixed(2));
}

export function computeCagr(initial: number, current: number, startedAt: string) {
  const years = Math.max(1 / 365, dayjs().diff(dayjs(startedAt), "day") / 365);
  const cagr = (current / initial) ** (1 / years) - 1;
  return Number((cagr * 100).toFixed(2));
}