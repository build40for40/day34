import type { ApiError, EndingRequest, EndingResponse, PunRequest, PunResponse, SessionResponse } from '../api-types';

async function post<Res>(route: string, body: unknown, signal?: AbortSignal): Promise<Res> {
  const response = await fetch(`${import.meta.env.BASE_URL}api/${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as ApiError | null;
    throw new Error(failure?.error ?? 'Something broke on our side.');
  }
  return (await response.json()) as Res;
}

export const startSession = () => post<SessionResponse>('session', {});
export const requestPun = (body: PunRequest, signal?: AbortSignal) => post<PunResponse>('pun', body, signal);
export const requestEnding = (body: EndingRequest) => post<EndingResponse>('ending', body);
