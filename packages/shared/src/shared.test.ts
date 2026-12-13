import test from 'node:test';
import assert from 'node:assert/strict';
import { calcChange, calcLineSubtotal, calcQtyFromAmount, formatPen } from './money';
import { getLocalDayAndNextMidnight } from './session';

test('calculos decimales en S/ sin deriva binaria', () => {
  assert.equal(calcLineSubtotal(0.25, 3.4), 0.85);
  assert.equal(calcLineSubtotal(3, 0.1) + calcLineSubtotal(1, 0.2), 0.5);
  assert.equal(calcQtyFromAmount(1.5, 6), 0.25);
  assert.equal(calcChange(8.7, 10), 1.3);
  assert.equal(formatPen(12.5), 'S/ 12.50');
});

test('ventana de sesion hasta las 00:00 America/Lima', () => {
  // 2026-12-13 23:30:00 America/Lima (UTC-5 => 2026-12-14T04:30:00.000Z)
  const nearMidnight = new Date('2026-12-14T04:30:00.000Z');
  const windowInfo = getLocalDayAndNextMidnight(nearMidnight, 'America/Lima');

  assert.equal(windowInfo.sessionDay, '2026-12-13');
  assert.equal(windowInfo.msUntilMidnight, 30 * 60 * 1000);
  assert.equal(windowInfo.nextMidnightIso, '2026-12-14T05:00:00.000Z');
});
