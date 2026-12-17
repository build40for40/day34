import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { THINGS, type EndingRequest, type EndingResponse, type Joke, type PunRequest, type Thing } from './api-types';
import { ENDING_PROMPT, LIVE_PROMPT } from './prompt';

/** How to ask. The eval compares a few of these. Models starting with `claude` go to Anthropic, the rest to OpenAI. */
export interface Settings {
  model: string;
  effort: 'none' | 'low' | 'medium' | 'high';
  /** Costs double and answers faster. On Claude only Opus has it. */
  fast?: boolean;
  /** Claude only. Haiku takes `disabled` and Sonnet takes `between_tools`, and both mean no thinking first. */
  thinking?: 'adaptive' | 'between_tools' | 'disabled';
  /** Who answers when Claude won't. Without one, a refusal is thrown. */
  backup?: Settings;
}
/** Opus, because Sonnet and Haiku were no quicker and much less funny. OpenAI steps in when Claude won't answer. */
export const LIVE: Settings = { model: 'claude-opus-5-5', effort: 'low', fast: true, backup: { model: 'gpt-6.2-sol', effort: 'low', fast: true } };
export const ENDING: Settings = { model: 'claude-opus-5-5', effort: 'low', fast: true, backup: { model: 'gpt-6.2-sol', effort: 'low', fast: true } };
/** The model marks each pun out of five. Anything lower stays in the box. Opus marks hard, so its 3 is OpenAI's 4. */
const FUNNY_ENOUGH = 3;
/** Most meetings have no easy targets and a silent box looks broken, so it gets keener as the seconds pass, then takes any decent groan. */
const KEEN_AFTER = 20;
const ANYTHING_AFTER = 50;
const REST_MS = 10 * 60_000;
const MAX_REFUSALS = 3;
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
  /** Always needed, because the safety check is OpenAI's. */
  openaiKey: string;
  anthropicKey?: string;
  /** Who's asking, as a hash. If somebody abuses the box, they can be blocked instead of all of us. */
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

export function toJoke(raw: Record<string, unknown>, latest: string[], quiet = 0): Joke | null {
  const pun = clean(raw.pun);
  if (!pun || !(Number(raw.funny) >= (quiet >= ANYTHING_AFTER ? FUNNY_ENOUGH - 1 : FUNNY_ENOUGH))) return null;
  const said = quoteFrom(clean(raw.said), latest);
  return said ? { said, pun, thing: asThing(raw.thing) } : null;
}

/** OpenAI's free safety check, which never counts against us. Answers which of these are fine to send on. */
async function areSafe(client: OpenAI, texts: string[]): Promise<boolean[]> {
  if (!texts.length) return [];
  const { results } = await client.moderations.create({ model: 'omni-moderation-latest', input: texts });
  return texts.map((_, i) => results[i]?.flagged === false);
}

interface Question {
  instructions: string;
  input: string;
  name: string;
  schema: Record<string, unknown>;
  timeout: number;
}

let claudeRefusals: number[] = [];

/** Three refusals close together and Claude gets a rest, because enough of them suspend it for the whole organisation. */
function claudeIsResting(now = Date.now()): boolean {
  claudeRefusals = claudeRefusals.filter((at) => now - at < REST_MS);
  return claudeRefusals.length >= MAX_REFUSALS;
}

async function ask(caller: Caller, settings: Settings, question: Question): Promise<Record<string, unknown>> {
  if (!settings.model.startsWith('claude')) return askOpenAI(caller, settings, question);
  const { backup } = settings;
  if (!backup || !claudeIsResting()) {
    try {
      return await askClaude(caller, settings, question);
    } catch (err) {
      const status = (err as { status?: number }).status;
      const refused = err instanceof RefusalError || status === 403;
      if (!backup || (!refused && !status)) throw err;
      if (refused) claudeRefusals.push(Date.now());
      console.error(`Claude wouldn't write the ${question.name}`, err instanceof RefusalError ? err.message : status);
    }
  }
  const raw = await askOpenAI(caller, backup, question);
  return typeof raw.funny === 'number' ? { ...raw, funny: raw.funny - 1 } : raw;
}

async function askClaude(caller: Caller, { model, effort, fast, thinking = 'adaptive' }: Settings, { instructions, input, schema, timeout }: Question) {
  if (!caller.anthropicKey) throw new Error('no Anthropic key');
  const client = new Anthropic({ apiKey: caller.anthropicKey, timeout, maxRetries: 0 });
  const response = await client.messages.create({
    model,
    max_tokens: 8000,
    thinking: { type: thinking },
    ...(fast ? { speed: 'fast' as const } : {}),
    system: [{ type: 'text', text: instructions, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: effort === 'none' ? 'low' : effort, format: { type: 'json_schema', schema } },
    metadata: { user_id: caller.visitor },
    messages: [{ role: 'user', content: input }],
  });
  // The category is the only clue to why, so it goes in the logs.
  if (response.stop_reason === 'refusal') throw new RefusalError(response.stop_details?.category ?? 'no category');
  const text = response.content.find((part) => part.type === 'text');
  return JSON.parse(text?.text ?? '') as Record<string, unknown>;
}

async function askOpenAI(caller: Caller, { model, effort, fast }: Settings, { instructions, input, name, schema, timeout }: Question) {
  const client = new OpenAI({ apiKey: caller.openaiKey, timeout, maxRetries: 0 });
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
  const client = new OpenAI({ apiKey: caller.openaiKey, timeout: 10_000, maxRetries: 0 });
  const [latestSafe, earlierSafe] = await areSafe(client, [request.latest.join('\n'), request.earlier.join('\n') || 'Nothing yet.']);
  if (!latestSafe) return null;
  const input = [block('told', request.told), block('earlier', earlierSafe ? request.earlier : []), block('latest', request.latest), block('mood', [(request.quiet ?? 0) >= KEEN_AFTER ? 'keen' : 'picky'])].join('\n\n');
  return ask(caller, settings, { instructions: LIVE_PROMPT, input, name: 'pun', schema: LIVE_SCHEMA, timeout: 15_000 });
}

export async function findPun(request: PunRequest, caller: Caller): Promise<Joke | null> {
  const raw = await askLive(request, caller);
  return raw && toJoke(raw, request.latest, request.quiet);
}

export async function writeEnding(request: EndingRequest, caller: Caller, settings: Settings = ENDING): Promise<EndingResponse> {
  const client = new OpenAI({ apiKey: caller.openaiKey, timeout: 20_000, maxRetries: 0 });
  const lines = request.transcript.map((line, i) => `[m${i + 1}] ${line}`);
  const groups = Array.from({ length: Math.ceil(lines.length / GROUP) }, (_, i) => lines.slice(i * GROUP, (i + 1) * GROUP));
  const safeGroups = await areSafe(client, groups.map((group) => group.join('\n')));
  const conversation = groups.filter((_, i) => safeGroups[i]).flat();
  if (!conversation.length) throw new RefusalError('nothing safe to send');

  const input = [block('told', request.told), block('conversation', conversation)].join('\n\n');
  const raw = await ask(caller, settings, { instructions: ENDING_PROMPT, input, name: 'ending', schema: ENDING_SCHEMA, timeout: 60_000 });
  const pepTalk = clean(raw.pep_talk);
  if (!pepTalk) throw new Error('empty');
  return { summary: clean(raw.summary), pepTalk, finalPun: clean(raw.final_pun) || null, thing: asThing(raw.thing) };
}
