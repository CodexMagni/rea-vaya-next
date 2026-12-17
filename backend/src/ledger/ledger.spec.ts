import { assertBalanced, EVENTS } from './ledger.js';

describe('ledger lines', () => {
  it('every standard event balances', () => {
    for (const make of Object.values(EVENTS)) expect(() => assertBalanced(make(1950))).not.toThrow();
  });

  it('a fare moves money from the commuter balance to fare revenue', () => {
    expect(EVENTS.fareCharged(1950)).toEqual([
      { account: 'COMMUTER_BALANCE', side: 'DEBIT', cents: 1950 },
      { account: 'FARE_REVENUE', side: 'CREDIT', cents: 1950 },
    ]);
  });

  it('rejects unbalanced lines', () => {
    expect(() =>
      assertBalanced([
        { account: 'GATEWAY_CLEARING', side: 'DEBIT', cents: 5000 },
        { account: 'RELOAD_SUSPENSE', side: 'CREDIT', cents: 4999 },
      ]),
    ).toThrow(/unbalanced/);
  });

  it('rejects zero, negative and fractional amounts', () => {
    for (const cents of [0, -100, 10.5]) {
      expect(() => assertBalanced(EVENTS.fareCharged(cents))).toThrow(/positive whole cents/);
    }
  });
});
