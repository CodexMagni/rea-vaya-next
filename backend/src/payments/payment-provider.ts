// docs/PAYMENT_INTEGRATION.md, "Two separate jobs". A PayFast sandbox provider
// would implement the same interface and nothing else would change.

export interface WebhookResult {
  eventId: string;
  gatewayRef: string;
  status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  amount: string;
  currency: string;
}

export interface PaymentProvider {
  readonly name: 'MOCK' | 'PAYFAST' | 'OZOW';

  createCheckout(input: { topupId: string; amount: string; currency: 'ZAR'; returnUrl: string }): Promise<{ gatewayRef: string; checkoutUrl: string }>;

  checkoutUrlFor(gatewayRef: string): string;

  /** Throws if the signature is wrong or the message is too old. */
  readWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<WebhookResult>;

  refund(gatewayRef: string, idempotencyKey: string): Promise<void>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** What the Reload screen lists. All go to the same mock checkout. */
export const PAYMENT_METHODS = [
  { id: 'payfast', label: 'PayFast', detail: 'Instant EFT, card, SnapScan', letters: 'PF', tint: '#F87171' },
  { id: 'ozow', label: 'Ozow Instant EFT', detail: 'All major SA banks', letters: 'OZ', tint: '#34D399' },
  { id: 'payshap', label: 'PayShap', detail: 'ShapID or cell number', letters: 'PS', tint: '#60A5FA' },
  { id: 'capitec', label: 'Capitec Pay', detail: 'Approve in your bank app', letters: 'CP', tint: '#22D3EE' },
  { id: 'card', label: 'Visa / Mastercard', detail: 'Debit or credit card', letters: 'VM', tint: '#FB923C' },
  { id: 'voucher', label: 'Cash voucher', detail: '1Voucher, OTT or station PIN', letters: 'CV', tint: '#C084FC' },
] as const;
