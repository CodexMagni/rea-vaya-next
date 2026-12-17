import { decimalToCents, fromCents, toCents } from './money.js';

describe('money', () => {
  it.each([
    ['22.65', 2265],
    ['50', 5000],
    ['50.5', 5050],
    ['0.01', 1],
    ['2000.00', 200000],
  ])('reads %s as %i cents', (text, cents) => {
    expect(toCents(text)).toBe(cents);
  });

  it.each(['10.001', '-5', 'abc', '', '1e3', ' 5'])('rejects %j', (text) => {
    expect(() => toCents(text)).toThrow();
  });

  it('writes cents with two decimals', () => {
    expect(fromCents(2265)).toBe('22.65');
    expect(fromCents(5)).toBe('0.05');
    expect(fromCents(-1950)).toBe('-19.50');
  });

  it('reads decimals without floating point error', () => {
    expect(decimalToCents({ toFixed: () => '0.30' })).toBe(30);
    expect(decimalToCents('-19.50')).toBe(-1950);
  });
});
