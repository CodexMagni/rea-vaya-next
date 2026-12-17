// The transport operator owns card balances. In real life that's Rea Vaya's
// system; here it's MockTransportProvider (docs/PAYMENT_INTEGRATION.md).

export interface TransportProvider {
  findCard(reference: string): Promise<{ accountRef: string; last4: string } | null>;
  getBalance(accountRef: string): Promise<{ amount: string; asOf: Date }>;

  // Calling either of these twice with the same key must change the balance once.
  credit(accountRef: string, amount: string, idempotencyKey: string): Promise<{ creditRef: string }>;
  debit(accountRef: string, amount: string, idempotencyKey: string): Promise<{ debitRef: string }>;
}

export const TRANSPORT_PROVIDER = Symbol('TRANSPORT_PROVIDER');

/** Only references starting with DEMO- are ever accepted. */
export const DEMO_CARD_REFERENCE = /^DEMO-CARD-\d{4}$/;
