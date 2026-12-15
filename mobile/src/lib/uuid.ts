export function generateUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const r = (Math.random() * 16) | 0;
    const v = char === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function formatPen(amount: number): string {
  return `S/ ${amount.toFixed(2)}`;
}

export function formatQty(qty: number, allowDecimal: boolean): string {
  if (!allowDecimal) return String(Math.round(qty));
  return Number(qty.toFixed(3)).toString();
}
