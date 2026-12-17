import type { EndingResponse } from '../api-types';
import { writeEnding } from '../claude';
import type { Env } from '../env';
import { HttpError, error, json, readJson } from '../http';
import { claudeKey, isRecord, limit, lines } from '../lines';

/** Half an hour of fast talking is about 35 KB. */
const MAX_BODY_BYTES = 256 * 1024;

export async function ending(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request, MAX_BODY_BYTES);
  if (!isRecord(body)) throw new HttpError(400, 'Send { transcript, told }.');
  const transcript = lines(body.transcript, 'transcript', 3000);
  const told = lines(body.told, 'told', 100);
  if (!transcript.length) throw new HttpError(400, 'Nothing has been said yet.');

  const key = claudeKey(env);
  await limit(env.SESSION_LIMITER, request);
  try {
    return json((await writeEnding({ transcript, told }, key)) satisfies EndingResponse);
  } catch (err) {
    console.error('Ending failed', err instanceof Error ? err.name : typeof err);
    return error(502, "The pun writer didn't answer. Try again.");
  }
}
