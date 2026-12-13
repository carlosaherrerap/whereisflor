import Decimal from 'decimal.js';

export function toDecimal(value: number | string | Decimal): Decimal {
  return new Decimal(value);
}

export function roundMoney(value: number | string | Decimal): number {
  return new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function roundQty(value: number | string | Decimal, allowsDecimal = true): number {
  const dec = new Decimal(value);
  return allowsDecimal
    ? dec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber()
    : dec.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
}

export function calcLineSubtotal(qty: number | string, unitPrice: number | string): number {
  return roundMoney(new Decimal(qty).times(new Decimal(unitPrice)));
}

export function calcQtyFromAmount(amountPen: number | string, unitPrice: number | string): number {
  const price = new Decimal(unitPrice);
  if (price.lte(0)) {
    throw new Error('El precio unitario debe ser mayor a 0.');
  }
  return roundQty(new Decimal(amountPen).dividedBy(price), true);
}

export function calcChange(totalPen: number | string, cashReceivedPen: number | string): number {
  const change = new Decimal(cashReceivedPen).minus(new Decimal(totalPen));
  return roundMoney(change);
}

export function formatPen(value: number | string): string {
  const num = roundMoney(value);
  return `S/ ${num.toFixed(2)}`;
}

export function formatQty(value: number | string, allowsDecimal: boolean): string {
  const dec = new Decimal(value);
  if (!allowsDecimal) {
    return dec.toFixed(0);
  }
  const fixed = dec.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
  return fixed.replace(/\.?0+$/, '');
}
