const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync('liquidity-engine.js', 'utf8'), context);
const analyse = context.window.JAMRUF_LIQUIDITY.analyse;

function candles(count, start = 100, step = 0.1) {
  return Array.from({ length: count }, (_, i) => {
    const close = start + i * step;
    return [i * 60_000, close - 0.03, close + 0.12, close - 0.12, close, 1000 + i];
  });
}

test('returns WAIT when fewer than 90 candles are supplied', () => {
  const result = analyse(candles(89), candles(100));
  assert.equal(result.side, 'WAIT');
  assert.equal(result.kind, 'NO CONFIRMATION');
  assert.match(result.reason, /Insufficient closed candles/);
});

test('returns a bounded technical score and the documented result shape', () => {
  const result = analyse(candles(110), candles(110, 200, 0.2));
  assert.ok(Number.isFinite(result.score));
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.ok(['BUY', 'SELL', 'WAIT'].includes(result.side));
  assert.ok(['REVERSAL LIKELY', 'TREND CONTINUATION LIKELY', 'NO CONFIRMATION'].includes(result.kind));
  assert.equal(result.checks.length, 5);
  assert.equal(result.confirmations, result.checks.filter(x => x.ok).length);
  assert.equal(Object.hasOwn(result, 'winProbability'), false);
});

test('ignores the still-forming final candle', () => {
  const closed = candles(110);
  const baseline = analyse(closed, candles(110, 200, 0.2));
  const withLiveCandle = closed.concat([[999999, 1, 999999, 0, 999999, 999999]]);
  const changedLiveHourly = candles(110, 200, 0.2).concat([[999999, 1, 999999, 0, 999999, 999999]]);
  const actual = analyse(withLiveCandle, changedLiveHourly);
  assert.equal(actual.score, baseline.score);
  assert.equal(actual.side, baseline.side);
  assert.equal(actual.kind, baseline.kind);
});
