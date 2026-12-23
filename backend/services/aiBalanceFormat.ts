export interface AiCreditBalance {
  startingBalance: number;
  remainingBalance: number;
  spentSinceReset: number;
  callsSinceReset: number;
  resetAt: number;
  updatedAt: number;
  lowThreshold: number;
  outOfCreditAt: number | null;
  isLow: boolean;
  isDepleted: boolean;
}

export interface AnthropicBillingSummary {
  configured: boolean;
  source: 'admin' | 'env' | null;
  last4: string;
  todayUsd?: number;
  monthUsd?: number;
  fetchedAt?: number;
  error?: string;
}

export const roundUsd = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;

export const parseUsdAmount = (
  raw: unknown,
  opts: { allowZero?: boolean; max?: number; label?: string } = {},
): number => {
  const { allowZero = true, max = 100_000, label = 'Amount' } = opts;
  const cleaned = typeof raw === 'string' ? raw.trim().replace(/^\$/, '') : raw;
  const n = typeof cleaned === 'number' ? cleaned : Number(cleaned);
  if (!Number.isFinite(n)) throw new Error(`${label} must be a valid dollar number.`);
  if (allowZero ? n < 0 : n <= 0) {
    throw new Error(allowZero ? `${label} cannot be negative.` : `${label} must be greater than zero.`);
  }
  if (n > max) throw new Error(`${label} must be at most $${max.toLocaleString()}.`);
  return roundUsd(n);
};

export const formatBalanceRow = (row: any): AiCreditBalance | null => {
  if (!row) return null;
  const startingBalance = roundUsd(Number(row.startingBalance) || 0);
  const remainingBalance = roundUsd(Number(row.remainingBalance) || 0);
  const spentSinceReset = roundUsd(Number(row.spentSinceReset) || 0);
  const callsSinceReset = Math.max(0, Math.trunc(Number(row.callsSinceReset) || 0));
  const resetAt = Number(row.resetAt) || 0;
  const updatedAt = Number(row.updatedAt) || 0;
  const lowThreshold = Math.max(0, roundUsd(Number(row.lowThreshold) || 0));
  const outOfCreditAt = row.outOfCreditAt != null ? Number(row.outOfCreditAt) : null;
  const isDepleted = Boolean(outOfCreditAt) || remainingBalance <= 0.005;
  const isLow = !isDepleted && remainingBalance <= lowThreshold;
  return {
    startingBalance,
    remainingBalance,
    spentSinceReset,
    callsSinceReset,
    resetAt,
    updatedAt,
    lowThreshold,
    outOfCreditAt,
    isLow,
    isDepleted,
  };
};

export interface CostReportBucket {
  starting_at?: string;
  ending_at?: string;
  results?: { amount?: string | number; currency?: string }[];
}

/**
 * Sums Anthropic `/v1/organizations/cost_report` buckets into today (UTC date prefix) and total USD.
 * Anthropic returns `amount` as a decimal string in cents (lowest USD unit), so each amount is divided by 100.
 */
export const sumAnthropicCostBuckets = (
  buckets: readonly CostReportBucket[],
  todayUtcPrefix: string,
): { todayUsd: number; monthUsd: number } => {
  let todayCents = 0;
  let totalCents = 0;
  for (const bucket of buckets) {
    const isToday = typeof bucket?.starting_at === 'string' && bucket.starting_at.startsWith(todayUtcPrefix);
    const results = Array.isArray(bucket?.results) ? bucket.results : [];
    for (const item of results) {
      if (item?.currency && String(item.currency).toUpperCase() !== 'USD') continue;
      const cents = Number(item?.amount);
      if (!Number.isFinite(cents) || cents < 0) continue;
      totalCents += cents;
      if (isToday) todayCents += cents;
    }
  }
  return {
    todayUsd: roundUsd(todayCents / 100),
    monthUsd: roundUsd(totalCents / 100),
  };
};
