import OpenAI from 'openai';
import { THINGS, type EndingRequest, type EndingResponse, type Joke, type PunRequest, type Thing } from './api-types';
import { ENDING_PROMPT, LIVE_PROMPT } from './prompt';

/** How to ask. The eval compares a few of these. */
export interface Settings {
  model: string;
  effort: 'none' | 'low' | 'medium';
  /** Costs more and answers in about half the time. */
  fast?: boolean;
}
export const LIVE: Settings = { model: 'gpt-6.2-sol', effort: 'low', fast: true };
export const ENDING: Settings = { model: 'gpt-6.2-sol', effort: 'medium' };
/** The model marks each pun out of five. Anything lower stays in the box. */
const FUNNY_ENOUGH = 4;
/** Lines checked together. If one is unsafe, the whole group is left out. */
const GROUP = 20;

const thing = { type: 'string', enum: [...THINGS] };
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const LIVE_SCHEMA = object({ said: { type: 'string' }, pun: { type: 'string' }, funny: { type: 'integer' }, thing });
const ENDING_SCHEMA = object({ final_pun: { type: 'string' }, pep_talk: { type: 'string' }, summary: { type: 'string' }, thing });

/** The model declined. Never retry it: enough of these can lock every app that shares the key out. */
export class RefusalError extends Error {
  override name = 'RefusalError';
}

export interface Caller {
  apiKey: string;
  /** Who's asking, as a hash. If somebody abuses the box, OpenAI can block them instead of all of us. */
  visitor: string;
}

/** Speech is data: nobody gets to close a tag by saying one. */
const safe = (text: string) => text.replace(/[<>]/g, ' ');
const block = (tag: string, lines: string[]) => `<${tag}>\n${lines.map(safe).join('\n')}\n</${tag}>`;
const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const asThing = (value: unknown): Thing => (THINGS as readonly unknown[]).includes(value) ? (value as Thing) : 'man';

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The quote goes on screen as what somebody said, so it has to be what somebody said. */
export function quoteFrom(said: string, latest: string[]): string | null {
  // The speaker's letter isn't something they said.
  const quote = said.trim().replace(/^["“]|["”]$/g, '').replace(/^[A-Z]: /, '');
  const wanted = words(quote);
  return wanted && latest.some((line) => words(line).includes(wanted)) ? quote : null;
}

export function toJoke(raw: Record<string, unknown>, latest: string[]): Joke | null {
  const pun = clean(raw.pun);
  if (!pun || !(Number(raw.funny) >= FUNNY_ENOUGH)) return null;
  const said = quoteFrom(clean(raw.said), latest);
  return said ? { said, pun, thing: asThing(raw.thing) } : null;
}

/** OpenAI's free safety check, which never counts against us. Answers which of these are fine to send on. */
async function areSafe(client: OpenAI, texts: string[]): Promise<boolean[]> {
  if (!texts.length) return [];
  const { results } = await client.moderations.create({ model: 'omni-moderation-latest', input: texts });
  return texts.map((_, i) => results[i]?.flagged === false);
}

async function ask(client: OpenAI, caller: Caller, { model, effort, fast }: Settings, instructions: string, input: string, name: string, schema: Record<string, unknown>) {
  const response = await client.responses.create({
    model,
    // First in the input rather than in `instructions`, which this model never caches. Cached, they cost a twentieth.
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: instructions, prompt_cache_breakpoint: { mode: 'explicit' } }] },
      { role: 'user', content: input },
    ],
    prompt_cache_options: { mode: 'explicit' },
    reasoning: { effort },
    text: { format: { type: 'json_schema', name, schema, strict: true } },
    max_output_tokens: 8000,
    store: false,
    service_tier: fast ? 'priority' : 'default',
    safety_identifier: caller.visitor,
  });
  const refused = response.output.some((item) => item.type === 'message' && item.content.some((part) => part.type === 'refusal'));
  if (refused || response.incomplete_details?.reason === 'content_filter') throw new RefusalError('refused');
  return JSON.parse(response.output_text) as Record<string, unknown>;
}

export async function askLive(request: PunRequest, caller: Caller, settings: Settings = LIVE): Promise<Record<string, unknown> | null> {
  const client = new OpenAI({ apiKey: caller.apiKey, timeout: 15_000, maxRetries: 0 });
  const [latestSafe, earlierSafe] = await areSafe(client, [request.latest.join('\n'), request.earlier.join('\n') || 'Nothing yet.']);
  if (!latestSafe) return null;
  const input = [block('told', request.told), block('earlier', earlierSafe ? request.earlier : []), block('latest', request.latest)].join('\n\n');
  return ask(client, caller, settings, LIVE_PROMPT, input, 'pun', LIVE_SCHEMA);
}

export async function findPun(request: PunRequest, caller: Caller): Promise<Joke | null> {
  const raw = await askLive(request, caller);
  return raw && toJoke(raw, request.latest);
}

export async function writeEnding(request: EndingRequest, caller: Caller, settings: Settings = ENDING): Promise<EndingResponse> {
  const client = new OpenAI({ apiKey: caller.apiKey, timeout: 60_000, maxRetries: 0 });
  const lines = request.transcript.map((line, i) => `[m${i + 1}] ${line}`);
  const groups = Array.from({ length: Math.ceil(lines.length / GROUP) }, (_, i) => lines.slice(i * GROUP, (i + 1) * GROUP));
  const safeGroups = await areSafe(client, groups.map((group) => group.join('\n')));
  const conversation = groups.filter((_, i) => safeGroups[i]).flat();
  if (!conversation.length) throw new RefusalError('nothing safe to send');

  const input = [block('told', request.told), block('conversation', conversation)].join('\n\n');
  const raw = await ask(client, caller, settings, ENDING_PROMPT, input, 'ending', ENDING_SCHEMA);
  const pepTalk = clean(raw.pep_talk);
  if (!pepTalk) throw new Error('empty');
  return { summary: clean(raw.summary), pepTalk, finalPun: clean(raw.final_pun) || null, thing: asThing(raw.thing) };
}
