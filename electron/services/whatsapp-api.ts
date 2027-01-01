import { app } from 'electron';

/** Minimal client for Meta's WhatsApp Cloud API: check and register the number, upload a PDF, send a message. */

/**
 * What a failed call means for the message:
 * - retry:   certainly not sent, worth trying again later
 * - auth:    certainly not sent, needs a new access token
 * - failed:  certainly not sent, trying again will not help
 * - unknown: may have been sent
 */
export type FailureKind = 'retry' | 'auth' | 'failed' | 'unknown';

export class WhatsAppApiError extends Error {
  constructor(message: string, readonly kind: FailureKind) { super(message); }
}

export interface ApiConfig { phoneNumberId: string; apiVersion: string; token: string }

const TIMEOUT_MS = 60_000;
const AUTH_CODES = new Set([0, 190]);
const THROTTLE_CODES = new Set([4, 80007, 130429, 131056]);
// Errors raised before a connection exists, so the request cannot have reached Meta
const NOT_CONNECTED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

const HINTS: Record<number, string> = {
  0: 'The access token is not valid. Paste a new one in Settings.',
  190: 'The access token has expired or is not valid. Paste a new one in Settings.',
  131030: 'This number is not on the test number\'s recipient list. Add it under API Setup in the Meta app.',
  131042: 'Meta reports a problem with the payment method of the WhatsApp account.',
  131047: 'More than 24 hours have passed since this phone last wrote to the test number. Send any WhatsApp message to the test number, then send again.',
  131026: 'WhatsApp could not deliver to this number. It may not be on WhatsApp.',
  132001: 'The message template does not exist in this language or is not approved yet.',
  132000: 'The message template does not have the expected number of values.',
  132015: 'Meta has paused the message template.',
  132016: 'Meta has disabled the message template.',
  133005: 'The PIN is wrong. This number already has a two-step verification PIN: enter that one, or change it in WhatsApp Manager.',
  133006: 'The number must be verified first, with the code Meta sends by SMS or call.',
  133008: 'Too many wrong PINs. Wait before trying again.',
  133009: 'The PIN was entered too quickly. Wait a little before trying again.',
  133010: 'The sending number is not registered yet. Use Register number in Settings.',
  133016: 'Too many registration attempts. Meta allows 10 in 72 hours, so try again later.',
};

function baseUrl(): string {
  // Test hook: only ever a server on this computer, and never in an installed app.
  const override = process.env.CLINIC_WHATSAPP_TEST_API;
  if (!app.isPackaged && override && /^http:\/\/127\.0\.0\.1:\d+$/.test(override)) return override;
  return 'https://graph.facebook.com';
}

async function call(cfg: ApiConfig, path: string, init: RequestInit, mayHaveSent: boolean): Promise<any> {
  let res: Response;
  let body: any;
  try {
    res = await fetch(`${baseUrl()}/${cfg.apiVersion}/${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await res.json().catch(() => null);
  } catch (err: any) {
    const code = err?.cause?.code;
    if (!mayHaveSent || NOT_CONNECTED.has(code)) {
      throw new WhatsAppApiError('Could not reach WhatsApp. Check the internet connection.', 'retry');
    }
    throw new WhatsAppApiError('The connection was lost while sending. Check with the patient before sending again.', 'unknown');
  }
  if (res.ok && !body?.error) return body;

  const error = body?.error;
  const code: number | undefined = typeof error?.code === 'number' ? error.code : undefined;
  const text = (code !== undefined && HINTS[code])
    || error?.error_data?.details || error?.message || `WhatsApp answered with error ${res.status}`;
  const message = code !== undefined ? `${text} (Meta error ${code})` : text;
  if (res.status === 401 || (code !== undefined && AUTH_CODES.has(code))) throw new WhatsAppApiError(message, 'auth');
  if (res.status === 429 || (code !== undefined && THROTTLE_CODES.has(code))) throw new WhatsAppApiError(message, 'retry');
  if (res.status >= 500) throw new WhatsAppApiError(message, mayHaveSent ? 'unknown' : 'retry');
  throw new WhatsAppApiError(message, 'failed');
}

export async function getPhoneNumber(cfg: ApiConfig): Promise<{ number: string; name: string; status: string }> {
  const r = await call(cfg, `${cfg.phoneNumberId}?fields=display_phone_number,verified_name,status`, { method: 'GET' }, false);
  return { number: r?.display_phone_number || '', name: r?.verified_name || '', status: r?.status || '' };
}

/** Registers a verified number for sending. Sets the PIN if the number has none yet. */
export async function registerNumber(cfg: ApiConfig, pin: string): Promise<void> {
  const r = await call(cfg, `${cfg.phoneNumberId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', pin }),
  }, false);
  if (r?.success !== true) throw new WhatsAppApiError('Meta did not confirm the registration. Press Check connection to see the status.', 'failed');
}

export async function uploadPdf(cfg: ApiConfig, pdf: Buffer, filename: string): Promise<string> {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', 'application/pdf');
  form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), filename);
  const r = await call(cfg, `${cfg.phoneNumberId}/media`, { method: 'POST', body: form }, false);
  if (!r?.id) throw new WhatsAppApiError('WhatsApp did not accept the PDF.', 'retry');
  return String(r.id);
}

/** Posts a message and returns WhatsApp's id for it. This means "accepted", not "delivered". */
export async function sendMessage(cfg: ApiConfig, to: string, content: Record<string, unknown>): Promise<string> {
  const r = await call(cfg, `${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, ...content }),
  }, true);
  const id = r?.messages?.[0]?.id;
  if (!id) throw new WhatsAppApiError('WhatsApp gave no confirmation. Check with the patient before sending again.', 'unknown');
  return String(id);
}
