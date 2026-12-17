import type { Env } from './env';
import { HttpError } from './http';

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

export function claudeKey(env: Env): string {
  if (!punsOn(env)) throw new HttpError(503, 'The puns are switched off for a bit.');
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, "The pun writer isn't set up yet.");
  return env.ANTHROPIC_API_KEY;
}
