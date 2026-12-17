import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Receipt } from '@/api/types';

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Makes the PDF on the phone and opens the share sheet. Nothing is uploaded. */
export async function shareReceipt(r: Receipt, rows: [string, string][]) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body { font-family: -apple-system, Roboto, sans-serif; color: #18181B; padding: 32px; }
    h1 { font-size: 20px; margin: 0 0 4px; } .demo { display: inline-block; background: #FEF3C7; color: #92400E; font-weight: 700; font-size: 12px; padding: 4px 10px; border-radius: 99px; }
    .amount { font-size: 32px; font-weight: 800; margin: 16px 0 4px; } table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    td { padding: 8px 0; border-top: 1px solid #E4E4E7; font-size: 13px; } td:last-child { text-align: right; font-weight: 600; }
    footer { margin-top: 24px; font-size: 11px; color: #52525B; }
  </style></head><body>
    <h1>Rea Vaya Next</h1><span class="demo">DEMO RECEIPT: NOT A REAL TICKET OR PAYMENT</span>
    <div class="amount">${r.fare ? `-R${escape(r.fare.amount)}` : 'Not charged'}</div>
    <div>${escape(r.from.name)} → ${escape(r.to?.name ?? 'No tap-out')}</div>
    <table>${rows.map(([k, v]) => `<tr><td>${escape(k)}</td><td>${escape(v)}</td></tr>`).join('')}</table>
    <footer>A student demo. Not affiliated with Rea Vaya or the City of Johannesburg. Times are Johannesburg time.</footer>
  </body></html>`;
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `Receipt ${r.reference}`, UTI: 'com.adobe.pdf' });
}
