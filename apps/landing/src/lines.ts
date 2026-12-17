import type { Env } from './env';
import { HttpError, error } from './http';
import { RefusalError, type Caller } from './writer';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A list of lines with the blank ones dropped, or a 400. */
export function lines(value: unknown, name: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max || !value.every((line) => typeof line === 'string')) {
    throw new HttpError(400, `Send ${name} as a list of up to ${max} lines.`);
  }
  return value.map((line: string) => line.trim()).filter(Boolean);
}

export async function limit(limiter: RateLimit, request: Request): Promise<void> {
  const { success } = await limiter.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
  if (!success) throw new HttpError(429, 'Slow down a bit. Try again in a minute.');
}

export const punsOn = (env: Env) => env.PUNS === 'true';

/** Checks the puns are on and works out who's asking. The visitor is a keyed hash, so nobody can turn it back into an address. */
export async function caller(request: Request, env: Env): Promise<Caller> {
  if (!punsOn(env)) throw new HttpError(503, 'The puns are switched off for a bit.');
  const { OPENAI_API_KEY: openaiKey, ANTHROPIC_API_KEY: anthropicKey } = env;
  if (!openaiKey || !anthropicKey) throw new HttpError(503, "The pun writer isn't set up yet.");
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', text.encode(openaiKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const hash = await crypto.subtle.sign('HMAC', key, text.encode(request.headers.get('cf-connecting-ip') ?? 'unknown'));
  return { openaiKey, anthropicKey, visitor: [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('') };
}

const REST_MS = 10 * 60_000;
const MAX_REFUSALS = 3;
let refusals: number[] = [];

/** A few refusals close together, from anybody, and this copy of the Worker stops asking for ten minutes. */
export function checkRefusals(now = Date.now()): void {
  refusals = refusals.filter((at) => now - at < REST_MS);
  if (refusals.length >= MAX_REFUSALS) throw new HttpError(503, 'The pun writer needs a lie down. Try again in ten minutes.');
}

/** 422 tells the page to stop asking for the rest of the meeting. */
export function failed(err: unknown, what: string): Response {
  console.error(`${what} failed`, err instanceof Error ? err.name : typeof err, err instanceof RefusalError ? err.message : '', (err as { status?: number })?.status ?? '');
  const status = (err as { status?: number })?.status;
  if (err instanceof RefusalError || status === 403) {
    refusals.push(Date.now());
    return error(422, "The pun writer isn't touching that one.");
  }
  return error(502, "The pun writer didn't answer. Try again.");
}
