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

test('requires at least 90 closed candles', () => {
  const result = analyse(candles(90), candles(100));
  assert.equal(result.side, 'WAIT');
  assert.equal(result.kind, 'NO CONFIRMATION');
  assert.match(result.reason, /90 closed candles/);
});

test('returns a bounded technical score and documented result shape', () => {
  const result = analyse(candles(111), candles(111, 200, 0.2));
  assert.ok(Number.isFinite(result.score));
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.ok(['BUY', 'SELL', 'WAIT'].includes(result.side));
  assert.ok(['REVERSAL LIKELY', 'TREND CONTINUATION LIKELY', 'NO CONFIRMATION'].includes(result.kind));
  assert.equal(result.checks.length, 5);
  assert.equal(result.confirmations, result.checks.filter(x => x.ok).length);
  assert.equal(Object.hasOwn(result, 'winProbability'), false);
});

test('ignores the still-forming final candle on both timeframes', () => {
  const closed = candles(111);
  const hourly = candles(111, 200, 0.2);
  const baseline = analyse(closed, hourly);
  const actual = analyse(closed.concat([[999999, 1, 999999, 0, 999999, 999999]]), hourly.concat([[999999, 1, 999999, 0, 999999, 999999]]));
  assert.equal(actual.score, baseline.score);
  assert.equal(actual.side, baseline.side);
  assert.equal(actual.kind, baseline.kind);
});

test('rejects malformed OHLC candles instead of scoring them', () => {
  const data = candles(111);
  for (let i = 0; i < 25; i++) data[i] = [i, 100, 90, 110, 101, 500];
  const result = analyse(data, candles(111, 200, 0.2));
  assert.equal(result.side, 'WAIT');
  assert.equal(result.kind, 'NO CONFIRMATION');
  assert.match(result.reason, /valid closed candles/);
});

test('does not treat a trend-only setup as a reversal', () => {
  const result = analyse(candles(111), candles(111, 200, 0.2));
  if (result.kind === 'REVERSAL LIKELY') {
    assert.ok(result.checks.some(x => x.name === 'Liquidity sweep' && x.ok));
    assert.ok(result.checks.some(x => x.name === 'Confirmed swing structure break' && x.ok));
  }
});
