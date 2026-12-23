import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatBalanceRow, parseUsdAmount, sumAnthropicCostBuckets } from './aiBalanceFormat';

test('parseUsdAmount accepts clean dollar strings and numbers and rejects invalid values', () => {
  assert.equal(parseUsdAmount('4.24'), 4.24);
  assert.equal(parseUsdAmount('$4.24'), 4.24);
  assert.equal(parseUsdAmount(0), 0);
  assert.throws(() => parseUsdAmount(-1), /negative/i);
  assert.throws(() => parseUsdAmount(0, { allowZero: false }), /greater than zero/i);
  assert.throws(() => parseUsdAmount('abc'), /valid dollar number/i);
  assert.throws(() => parseUsdAmount(999_999), /at most/i);
});

test('formatBalanceRow flags healthy, low, and depleted states accurately', () => {
  assert.equal(formatBalanceRow(null), null);

  const healthy = formatBalanceRow({
    startingBalance: '4.240000',
    remainingBalance: '3.912500',
    spentSinceReset: '0.327500',
    callsSinceReset: 7,
    resetAt: 1000,
    updatedAt: 2000,
    lowThreshold: '1.000000',
    outOfCreditAt: null,
  })!;
  assert.equal(healthy.remainingBalance, 3.9125);
  assert.equal(healthy.isLow, false);
  assert.equal(healthy.isDepleted, false);

  const low = formatBalanceRow({
    startingBalance: '4.24',
    remainingBalance: '0.85',
    spentSinceReset: '3.39',
    callsSinceReset: 42,
    resetAt: 1000,
    updatedAt: 2000,
    lowThreshold: '1.00',
    outOfCreditAt: null,
  })!;
  assert.equal(low.isLow, true);
  assert.equal(low.isDepleted, false);

  const depletedByApi = formatBalanceRow({
    startingBalance: '4.24',
    remainingBalance: '0.20',
    spentSinceReset: '4.04',
    callsSinceReset: 50,
    resetAt: 1000,
    updatedAt: 2000,
    lowThreshold: '1.00',
    outOfCreditAt: 3000,
  })!;
  assert.equal(depletedByApi.isLow, false);
  assert.equal(depletedByApi.isDepleted, true);
});

test('sumAnthropicCostBuckets converts Anthropic cents strings into today and month USD totals', () => {
  const buckets = [
    {
      starting_at: '2026-12-01T00:00:00Z',
      ending_at: '2026-12-02T00:00:00Z',
      results: [
        { amount: '125.5', currency: 'USD' },
        { amount: '24.5', currency: 'USD' },
      ],
    },
    {
      starting_at: '2026-12-23T00:00:00Z',
      ending_at: '2026-12-24T00:00:00Z',
      results: [
        { amount: '42.25', currency: 'USD' },
        { amount: '7.75', currency: 'USD' },
        { amount: '999', currency: 'EUR' }, // ignored non-USD
      ],
    },
  ];
  const sums = sumAnthropicCostBuckets(buckets, '2026-12-23');
  assert.equal(sums.todayUsd, 0.5);
  assert.equal(sums.monthUsd, 2);
});
