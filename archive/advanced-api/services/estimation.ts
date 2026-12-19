export interface Sample {
  estimate: number;
  actual: number;
}

export interface EstimationStats {
  count: number;
  accuracyPercent: number | null;
  /** actual / estimate on average. Above 1 means tasks take longer than estimated. */
  avgRatio: number | null;
  bias: 'underestimate' | 'overestimate' | 'accurate' | null;
}

export function estimationAccuracy(samples: Sample[]): EstimationStats {
  const valid = samples.filter((s) => s.estimate > 0 && s.actual > 0);
  if (valid.length === 0) return { count: 0, accuracyPercent: null, avgRatio: null, bias: null };
  const acc = valid.map((s) => Math.max(0, 1 - Math.abs(s.estimate - s.actual) / s.actual));
  const ratio = valid.map((s) => s.actual / s.estimate);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const avgRatio = mean(ratio);
  return {
    count: valid.length,
    accuracyPercent: Math.round(mean(acc) * 100),
    avgRatio: Math.round(avgRatio * 100) / 100,
    bias: avgRatio > 1.15 ? 'underestimate' : avgRatio < 0.85 ? 'overestimate' : 'accurate',
  };
}
