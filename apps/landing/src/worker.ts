import type { Env } from './env';
import { HttpError, error } from './http';
import { ending } from './routes/ending';
import { pun } from './routes/pun';
import { session } from './routes/session';

type Route = (request: Request, env: Env) => Promise<Response>;

const routes: Record<string, Route> = {
  '/day34/api/session': session,
  '/day34/api/pun': pun,
  '/day34/api/ending': ending,
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const route = routes[pathname];
    if (!route) return error(404, 'No such route.');
    if (request.method !== 'POST') return error(405, 'Use POST.', { allow: 'POST' });

    try {
      return await route(request, env);
    } catch (err) {
      if (err instanceof HttpError) return error(err.status, err.message);
      // Only the kind of error, never its message: that could quote the meeting.
      console.error('Route failed', pathname, err instanceof Error ? err.name : typeof err);
      return error(500, 'Something broke on our side.');
    }
  },
} satisfies ExportedHandler<Env>;
