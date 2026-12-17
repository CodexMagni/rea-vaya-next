import { Controller, Get, Header, HttpCode, Logger, Param, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Public } from '../auth/auth.decorators.js';
import { decimalToCents, fromCents } from '../common/money.js';
import { PrismaService } from '../common/prisma.service.js';
import type { Env } from '../config/env.js';
import { sign } from './signature.js';

// The pretend payment company (docs/PAYMENT_INTEGRATION.md, "The mock checkout page").
// It lives outside /api/v1 and only talks to the API through signed notifications.
// No logos, no card or bank fields, and a banner saying no real money moves.

const ACTIONS = {
  approve: { label: 'Approve', tests: 'Normal success' },
  decline: { label: 'Decline', tests: 'Failed payment' },
  cancel: { label: 'Cancel', tests: 'User changes their mind' },
  'approve-twice': { label: 'Approve, notify twice', tests: 'Duplicate protection' },
  'approve-delayed': { label: 'Approve, notify in 30 seconds', tests: 'App shows pending, then updates' },
  'wrong-amount': { label: 'Approve with the wrong amount', tests: 'Amount check' },
  'bad-signature': { label: 'Approve with a bad signature', tests: 'Signature check' },
  close: { label: 'Close without paying', tests: 'Expiry' },
} as const;
type Action = keyof typeof ACTIONS;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@ApiExcludeController()
@Public()
@Controller('mock-gateway')
export class MockGatewayController {
  private readonly logger = new Logger('MockGateway');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('checkout/:ref')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async checkout(@Param('ref') ref: string) {
    const session = await this.session(ref);
    if (!session) return page('Checkout not found', '<p>This checkout link is not valid.</p>');
    const amount = fromCents(decimalToCents(session.amount));
    const buttons = (Object.keys(ACTIONS) as Action[])
      .map((a, i) => {
        const cls = i === 0 ? 'primary' : a === 'decline' || a === 'cancel' || a === 'close' ? 'quiet' : 'test';
        return `<form method="post" action="/mock-gateway/checkout/${esc(ref)}/${a}">
          <button class="${cls}" type="submit">${ACTIONS[a].label}<small>${ACTIONS[a].tests}</small></button></form>`;
      })
      .join('');
    return page(
      'Demo checkout',
      `<p class="label">Reload for card account •••• ${esc(session.accountLast4)}</p>
       <p class="amount">R${amount} <span>ZAR</span></p>
       <p class="meta">Method: ${esc(session.method)} (simulated) · Ref ${esc(ref)}</p>
       <div class="actions">${buttons}</div>`,
    );
  }

  @Post('checkout/:ref/:action')
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async act(@Param('ref') ref: string, @Param('action') action: string) {
    const session = await this.session(ref);
    if (!session || !(action in ACTIONS)) return page('Checkout not found', '<p>This checkout link is not valid.</p>');
    const back = `<a class="primary button" href="reavayanext://reload/${session.topupId}">Return to the app</a>`;
    const amount = fromCents(decimalToCents(session.amount));
    const send = (status: 'SUCCEEDED' | 'FAILED' | 'CANCELLED', opts: { amount?: string; badSignature?: boolean } = {}) =>
      this.notify({ eventId: `evt_${ref}_${status.toLowerCase()}`, gatewayRef: ref, status, amount: opts.amount ?? amount, currency: 'ZAR' }, opts.badSignature);

    let note: string;
    switch (action as Action) {
      case 'approve':
        note = `Payment approved. Notification answered ${await send('SUCCEEDED')}.`;
        break;
      case 'decline':
        note = `Payment declined. Notification answered ${await send('FAILED')}.`;
        break;
      case 'cancel':
        note = `Payment cancelled. Notification answered ${await send('CANCELLED')}.`;
        break;
      case 'approve-twice': {
        const [a, b] = await Promise.all([send('SUCCEEDED'), send('SUCCEEDED')]);
        note = `Approved and notified twice at once. Answers: ${a} and ${b}. The card is credited once.`;
        break;
      }
      case 'approve-delayed':
        setTimeout(() => void send('SUCCEEDED'), 30_000).unref();
        note = 'Approved. The notification will be sent in 30 seconds, so the app shows the reload as pending first.';
        break;
      case 'wrong-amount':
        note = `Approved for R${fromCents(decimalToCents(session.amount) + 100)} instead of R${amount}. Notification answered ${await send('SUCCEEDED', { amount: fromCents(decimalToCents(session.amount) + 100) })}; nothing should change.`;
        break;
      case 'bad-signature':
        note = `Approved, but signed with the wrong key. Notification answered ${await send('SUCCEEDED', { badSignature: true })}; it should be 401.`;
        break;
      case 'close':
        note = 'Closed without paying. The reload stays waiting for payment, then expires after 30 minutes.';
        break;
    }
    return page('Demo checkout', `<p>${esc(note)}</p>${back}`);
  }

  private async session(ref: string) {
    if (!/^mg_[A-Za-z0-9_-]{8,40}$/.test(ref)) return null;
    const payment = await this.prisma.payment.findUnique({
      where: { provider_gatewayRef: { provider: 'MOCK', gatewayRef: ref } },
      include: { topup: { include: { account: true } } },
    });
    if (!payment) return null;
    return { topupId: payment.topupId, amount: payment.amount, method: payment.topup.methodLabel, accountLast4: payment.topup.account.providerRef.slice(-4) };
  }

  /** Signs and sends a notification, retrying with a fresh timestamp but the same eventId. Returns the last status. */
  private async notify(body: Record<string, string>, badSignature = false): Promise<string> {
    const raw = JSON.stringify(body);
    const port = this.config.get('PORT', { infer: true });
    const url = process.env.INTERNAL_API_URL ?? `http://127.0.0.1:${port}/api/v1/webhooks/mock`;
    const secret = badSignature ? 'not-the-real-secret-not-the-real-secret' : this.config.get('MOCK_GATEWAY_SECRET', { infer: true });
    let status = 'no answer';
    for (const wait of [0, 1_000, 5_000]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const timestamp = String(Math.floor(Date.now() / 1000));
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-mock-timestamp': timestamp, 'x-mock-signature': sign(raw, timestamp, secret) },
          body: raw,
        });
        status = String(res.status);
        if (res.status < 500) break;
      } catch (e) {
        status = 'no answer';
        this.logger.warn(`Notification failed: ${(e as Error).message}`);
      }
    }
    return status;
  }
}

function page(title: string, body: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>
*{box-sizing:border-box}body{margin:0;background:#121214;color:#F4F4F5;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.banner{background:#FBBF24;color:#121214;font-weight:700;text-align:center;padding:12px}
main{max-width:440px;margin:0 auto;padding:24px 20px}h1{font-size:20px;margin:0 0 16px}
.card{background:#1C1C21;border:1px solid rgba(255,255,255,.06);border-radius:24px;padding:20px}
.label,.meta{color:#A1A1AA;font-size:13px;margin:0}.amount{font-size:32px;font-weight:800;margin:4px 0}.amount span{font-size:14px;color:#A1A1AA}
.actions{display:grid;gap:10px;margin-top:20px}form{margin:0}
button,.button{display:block;width:100%;min-height:52px;border:0;border-radius:16px;padding:12px 16px;font:inherit;font-weight:700;text-align:left;cursor:pointer;text-decoration:none}
button small{display:block;font-weight:500;font-size:12px;opacity:.8}
.primary{background:#F97316;color:#121214}.test{background:#26262D;color:#F4F4F5}.quiet{background:transparent;color:#F4F4F5;border:1px solid #3F3F46}
.button{text-align:center;margin-top:16px}
</style></head><body><div class="banner">Demo checkout. No real money.</div><main><h1>${esc(title)}</h1><div class="card">${body}</div>
<p class="meta" style="margin-top:16px">Rea Vaya Next is an unofficial hobby project. This page never asks for card or bank details.</p></main></body></html>`;
}
