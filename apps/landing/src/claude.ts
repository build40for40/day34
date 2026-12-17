import Anthropic from '@anthropic-ai/sdk';
import { PUN_CORE_V03, buildMeetingSystemPrompt } from '@pundora/api/src/prompt-v03.ts';
import { THINGS, type EndingRequest, type EndingResponse, type Joke, type PunRequest, type Thing } from './api-types';

/** Chilli 1, the default we agreed. */
const CHILLI = 1;

export const PUN_MODEL = 'claude-sonnet-5-5';
export const ENDING_MODEL = 'claude-sonnet-5-5';
/** Claude marks each pun out of five. Anything lower stays in the box. */
const FUNNY_ENOUGH = 4;

const THINGS_NOTE = `\`thing\` is the photo that jumps out with the pun. Pick the one the pun is about, and only when it really fits:
- loaf: a loaf of bread. Dough, baking, rising, loafing, crust, money as bread
- owl: a barn owl. Night, wisdom, hooting
- pint: a pint of beer. Pubs, drinking, rounds, points
- hands: two hands pulling a paper cracker apart. Pulling, snapping, sharing
- ginger: a gingerbread man with a bitten leg. Biscuits, legs, running, being bitten
- wave: a doorman waving. Hello, goodbye, waves, doors
- thumb: a giant thumb. Thumbs, rules, approval
- man: a man laughing. Use him when nothing above fits
- woman: a woman groaning into her hand. Use her when nothing above fits and the pun is a real groaner`;

/** Only the job and the answer's shape. How to write a pun lives in the shared core, so change it there. */
export const LIVE_ADDITIONS = `## You are listening to a meeting as it happens

Lines arrive typed by software, so expect misheard words, and never build a pun on something that looks like a mistake. \`<latest>\` is what was just said. \`<earlier>\` came before it and is there for second meanings and callbacks. \`<told>\` is what you have already said, so do not use those pun words again.

You are a box on the table. When you have a pun you rattle, and somebody opens you. That makes speed matter, so this replaces the long drafting step: write three to six rough lines in \`drafts\`, at least one for each different thing in \`<latest>\`, then choose.

The pun answers one line in \`<latest>\`, and the room has to get it at once. Most of the time there is nothing good, and then \`pun\` is an empty string. A box that opens for a weak pun is worse than one that stays shut. If the subject is closed, return an empty string and no drafts.

- \`said\`: the words your pun answers, copied exactly from one line in \`<latest>\`, 14 words or fewer. It has to show why the pun works.
- \`pun\`: the line, or an empty string.
- \`funny\`: 1 to 5. Be strict. 3 is a polite smile, 4 gets a groan out loud, 5 gets repeated later.
- ${THINGS_NOTE}`;

const thing = { type: 'string', enum: [...THINGS] };
const object = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const LIVE_SCHEMA = object({
  drafts: { type: 'array', items: { type: 'string' } },
  said: { type: 'string' },
  pun: { type: 'string' },
  funny: { type: 'integer' },
  thing,
});

/** The ending only, in the order the prompt wants it thought about. */
export const ENDING_SCHEMA = object({
  drafts: { type: 'array', items: { type: 'string' } },
  final_pun: { type: 'string' },
  pep_talk: { type: 'string' },
  summary: { type: 'string' },
  thing,
});

export class ClaudeError extends Error {
  override name: string = 'ClaudeError';
}

/** Speech is data: nobody gets to close a tag by saying one. */
const safe = (text: string) => text.replace(/[<>]/g, ' ');
const block = (tag: string, lines: string[]) => `<${tag}>\n${lines.map(safe).join('\n')}\n</${tag}>`;
const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const asThing = (value: unknown): Thing => (THINGS as readonly unknown[]).includes(value) ? (value as Thing) : 'man';

/** Claude declined. Never retry it: enough of these and the model is suspended for the whole organisation. */
export class RefusalError extends ClaudeError {
  override name = 'RefusalError';
}

function readJson(response: {
  stop_reason: string | null;
  stop_details?: { category?: string | null } | null;
  content: { type: string }[];
}): Record<string, unknown> {
  if (response.stop_reason === 'refusal') throw new RefusalError(response.stop_details?.category ?? 'no category');
  if (response.stop_reason === 'max_tokens') throw new ClaudeError('max_tokens');
  const text = response.content.find((part): part is { type: 'text'; text: string } => part.type === 'text');
  try {
    return JSON.parse(text?.text ?? '') as Record<string, unknown>;
  } catch {
    throw new ClaudeError('bad json');
  }
}

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The quote goes on screen as what somebody said, so it has to be what somebody said. */
export function quoteFrom(said: string, latest: string[]): string | null {
  const wanted = words(said);
  return wanted && latest.some((line) => words(line).includes(wanted)) ? said.trim().replace(/^["“]|["”]$/g, '') : null;
}

export function toJoke(raw: Record<string, unknown>, latest: string[]): Joke | null {
  const pun = clean(raw.pun);
  if (!pun || !(Number(raw.funny) >= FUNNY_ENOUGH)) return null;
  const said = quoteFrom(clean(raw.said), latest);
  return said ? { said, pun, thing: asThing(raw.thing) } : null;
}

/** How to ask. The evals compare a few of these. */
export interface LiveSettings {
  model: string;
  thinking: { type: 'between_tools' } | { type: 'adaptive' } | { type: 'disabled' };
  effort: 'low' | 'medium' | 'high';
}
export const LIVE: LiveSettings = { model: PUN_MODEL, thinking: { type: 'between_tools' }, effort: 'low' };

export async function askLive(request: PunRequest, apiKey: string, { model, thinking, effort }: LiveSettings = LIVE): Promise<Record<string, unknown>> {
  const client = new Anthropic({ apiKey, timeout: 15_000, maxRetries: 0 });
  const response = await client.messages.create({
    model,
    max_tokens: 4096,
    thinking,
    system: [{ type: 'text', text: `${PUN_CORE_V03}\n\n${LIVE_ADDITIONS}`, cache_control: { type: 'ephemeral' } }],
    output_config: { effort, format: { type: 'json_schema', schema: LIVE_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [`<chilli>${CHILLI}</chilli>`, block('told', request.told), block('earlier', request.earlier), block('latest', request.latest)].join('\n\n'),
      },
    ],
  });
  return readJson(response);
}

export async function findPun(request: PunRequest, apiKey: string): Promise<Joke | null> {
  return toJoke(await askLive(request, apiKey), request.latest);
}

export async function writeEnding(request: EndingRequest, apiKey: string, model = ENDING_MODEL): Promise<EndingResponse> {
  const client = new Anthropic({ apiKey, timeout: 90_000, maxRetries: 1 });
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16_000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: buildMeetingSystemPrompt(),
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ENDING_SCHEMA } },
    messages: [
      {
        role: 'user',
        content: [
          `<chilli>${CHILLI}</chilli>`,
          block('told', request.told),
          block('conversation', request.transcript.map((line, i) => `[m${i + 1}] ${line}`)),
          `The puns in <told> have been used, so do not use those pun words again. Write only the ending for this meeting: \`drafts\`, \`final_pun\` (an empty string if nothing is good enough), \`pep_talk\`, \`summary\` and \`thing\`. The pep talk is 45 words or fewer, and it stops before the final pun, which is shown under it.\n\n${THINGS_NOTE}`,
        ].join('\n\n'),
      },
    ],
  });
  const raw = readJson(response);
  const pepTalk = clean(raw.pep_talk);
  if (!pepTalk) throw new ClaudeError('empty');
  return { summary: clean(raw.summary), pepTalk, finalPun: clean(raw.final_pun) || null, thing: asThing(raw.thing) };
}
