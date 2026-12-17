import type { PunResponse } from '../api-types';
import { findPun } from '../writer';
import type { Env } from '../env';
import { HttpError, json, readJson } from '../http';
import { caller, checkRefusals, failed, isRecord, limit, lines } from '../lines';

const MAX_BODY_BYTES = 32 * 1024;

export async function pun(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request, MAX_BODY_BYTES);
  if (!isRecord(body)) throw new HttpError(400, 'Send { earlier, latest, told }.');
  const earlier = lines(body.earlier, 'earlier', 60);
  const latest = lines(body.latest, 'latest', 30);
  const told = lines(body.told, 'told', 100);
  if (!latest.length) throw new HttpError(400, 'Nothing has been said yet.');

  const who = await caller(request, env);
  checkRefusals();
  await limit(env.PUN_LIMITER, request);
  try {
    return json({ joke: await findPun({ earlier, latest, told, quiet: Number(body.quiet) || 0 }, who) } satisfies PunResponse);
  } catch (err) {
    return failed(err, 'Pun');
  }
}
