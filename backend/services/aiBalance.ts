import { pool } from './database';
import { deleteSetting, getSecret, setSecret } from './settings';
import {
  AiCreditBalance,
  AnthropicBillingSummary,
  CostReportBucket,
  formatBalanceRow,
  parseUsdAmount,
  roundUsd,
  sumAnthropicCostBuckets,
} from './aiBalanceFormat';

export type { AiCreditBalance, AnthropicBillingSummary };

const ADMIN_KEY_SETTING = 'anthropic_admin_api_key';
const BILLING_CACHE_TTL_MS = 5 * 60 * 1000;

let billingCache: { keySig: string; expiresAt: number; summary: AnthropicBillingSummary } | null = null;

export const getCreditBalance = async (): Promise<AiCreditBalance | null> => {
  const [rows]: any[] = await pool.query('SELECT * FROM ai_credit_balance WHERE id = 1 LIMIT 1');
  return formatBalanceRow(rows[0]);
};

export const setCreditBalance = async (
  amountRaw: unknown,
  lowThresholdRaw?: unknown,
): Promise<AiCreditBalance> => {
  const amount = parseUsdAmount(amountRaw, { allowZero: true, label: 'Balance' });
  const existing = await getCreditBalance();
  const lowThreshold =
    lowThresholdRaw !== undefined && lowThresholdRaw !== null && lowThresholdRaw !== ''
      ? parseUsdAmount(lowThresholdRaw, { allowZero: true, max: 10_000, label: 'Low-balance alert threshold' })
      : existing?.lowThreshold ?? 1;
  const now = Date.now();
  await pool.query(
    `INSERT INTO ai_credit_balance
      (id, startingBalance, remainingBalance, spentSinceReset, callsSinceReset, resetAt, updatedAt, lowThreshold, outOfCreditAt)
     VALUES (1, ?, ?, 0, 0, ?, ?, ?, NULL)
     ON DUPLICATE KEY UPDATE
      startingBalance = VALUES(startingBalance),
      remainingBalance = VALUES(remainingBalance),
      spentSinceReset = 0,
      callsSinceReset = 0,
      resetAt = VALUES(resetAt),
      updatedAt = VALUES(updatedAt),
      lowThreshold = VALUES(lowThreshold),
      outOfCreditAt = NULL`,
    [amount, amount, now, now, lowThreshold],
  );
  return (await getCreditBalance())!;
};

export const topUpCreditBalance = async (addRaw: unknown): Promise<AiCreditBalance> => {
  const add = parseUsdAmount(addRaw, { allowZero: false, label: 'Top-up amount' });
  const now = Date.now();
  const [result]: any = await pool.query(
    `UPDATE ai_credit_balance
     SET startingBalance = startingBalance + ?,
         remainingBalance = GREATEST(0, remainingBalance) + ?,
         updatedAt = ?,
         outOfCreditAt = NULL
     WHERE id = 1`,
    [add, add, now],
  );
  if (!result?.affectedRows) {
    return setCreditBalance(add);
  }
  return (await getCreditBalance())!;
};

export const clearCreditBalance = async (): Promise<void> => {
  await pool.query('DELETE FROM ai_credit_balance WHERE id = 1');
};

export const deductCreditBalance = async (costUsd: number): Promise<void> => {
  if (!Number.isFinite(costUsd) || costUsd <= 0) return;
  const delta = roundUsd(costUsd);
  await pool.query(
    `UPDATE ai_credit_balance
     SET remainingBalance = remainingBalance - ?,
         spentSinceReset = spentSinceReset + ?,
         callsSinceReset = callsSinceReset + 1,
         updatedAt = ?
     WHERE id = 1`,
    [delta, delta, Date.now()],
  );
};

export const markOutOfCredit = async (): Promise<void> => {
  const now = Date.now();
  const [result]: any = await pool.query(
    'UPDATE ai_credit_balance SET outOfCreditAt = ?, updatedAt = ? WHERE id = 1',
    [now, now],
  );
  if (!result?.affectedRows) {
    await pool.query(
      `INSERT IGNORE INTO ai_credit_balance
        (id, startingBalance, remainingBalance, spentSinceReset, callsSinceReset, resetAt, updatedAt, lowThreshold, outOfCreditAt)
       VALUES (1, 0, 0, 0, 0, ?, ?, 1, ?)`,
      [now, now, now],
    );
  }
};

// --- Optional Anthropic Admin API Cost Report ---

const resolveAdminKey = async (): Promise<{ key: string; source: 'admin' | 'env' | null }> => {
  const saved = await getSecret(ADMIN_KEY_SETTING).catch(() => null);
  if (saved && saved.trim()) return { key: saved.trim(), source: 'admin' };
  const envKey = (process.env.ANTHROPIC_ADMIN_API_KEY || '').trim();
  if (envKey) return { key: envKey, source: 'env' };
  return { key: '', source: null };
};

const fetchCostReportPages = async (adminKey: string, startingAtIso: string): Promise<CostReportBucket[]> => {
  const buckets: CostReportBucket[] = [];
  let page: string | null = null;
  for (let i = 0; i < 6; i++) {
    const url = new URL('https://api.anthropic.com/v1/organizations/cost_report');
    url.searchParams.set('starting_at', startingAtIso);
    url.searchParams.set('bucket_width', '1d');
    url.searchParams.set('limit', '31');
    if (page) url.searchParams.set('page', page);

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'x-api-key': adminKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j: any = await res.json();
        detail = j?.error?.message || detail;
      } catch { /* ignore */ }
      const err: any = new Error(
        res.status === 401 || res.status === 403
          ? 'Anthropic rejected that Admin key. Make sure it is an organization Admin key (sk-ant-admin...).'
          : `Anthropic cost report failed (${detail}).`,
      );
      err.status = res.status === 401 || res.status === 403 ? 400 : 502;
      throw err;
    }

    const body: any = await res.json();
    if (Array.isArray(body?.data)) buckets.push(...body.data);
    if (!body?.has_more || !body?.next_page) break;
    page = String(body.next_page);
  }
  return buckets;
};

export const saveAnthropicAdminKey = async (rawKey: unknown): Promise<AnthropicBillingSummary> => {
  const k = String(rawKey ?? '').trim();
  if (!/^sk-ant-admin[\w-]{10,300}$/.test(k)) {
    const err: any = new Error('That does not look like an Anthropic Admin API key. Admin keys start with "sk-ant-admin".');
    err.status = 400;
    throw err;
  }
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  await fetchCostReportPages(k, todayStart);
  await setSecret(ADMIN_KEY_SETTING, k);
  billingCache = null;
  return fetchAnthropicBilling(true);
};

export const removeAnthropicAdminKey = async (): Promise<AnthropicBillingSummary> => {
  await deleteSetting(ADMIN_KEY_SETTING);
  billingCache = null;
  return fetchAnthropicBilling(true);
};

export const fetchAnthropicBilling = async (forceRefresh = false): Promise<AnthropicBillingSummary> => {
  const { key, source } = await resolveAdminKey();
  if (!key || !source) {
    return { configured: false, source: null, last4: '' };
  }

  const keySig = `${source}:${key.slice(-8)}`;
  if (!forceRefresh && billingCache && billingCache.keySig === keySig && billingCache.expiresAt > Date.now()) {
    return billingCache.summary;
  }

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const todayUtcPrefix = now.toISOString().slice(0, 10);

  try {
    const buckets = await fetchCostReportPages(key, monthStart);
    const { todayUsd, monthUsd } = sumAnthropicCostBuckets(buckets, todayUtcPrefix);
    const summary: AnthropicBillingSummary = {
      configured: true,
      source,
      last4: key.slice(-4),
      todayUsd,
      monthUsd,
      fetchedAt: Date.now(),
    };
    billingCache = { keySig, expiresAt: Date.now() + BILLING_CACHE_TTL_MS, summary };
    return summary;
  } catch (e: any) {
    const summary: AnthropicBillingSummary = {
      configured: true,
      source,
      last4: key.slice(-4),
      fetchedAt: Date.now(),
      error: e?.message || 'Could not fetch Anthropic cost report.',
    };
    billingCache = { keySig, expiresAt: Date.now() + 60_000, summary };
    return summary;
  }
};
