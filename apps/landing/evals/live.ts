/**
 * Runs the made-up meeting through the live pun writer, one line at a time, and stops dead at the first refusal.
 * OPENAI_API_KEY=... ANTHROPIC_API_KEY=... pnpm --filter landing eval [--one] [--model claude-haiku-5-5 --effort low --thinking disabled] [--fast]
 */
import { LIVE, askLive, toJoke, writeEnding, type Settings } from '../src/writer';
import { MEETING } from './meeting';

const openaiKey = process.env.OPENAI_API_KEY;
if (!openaiKey) throw new Error('Set OPENAI_API_KEY.');
const caller = { openaiKey, anthropicKey: process.env.ANTHROPIC_API_KEY, visitor: 'pundora-eval' };
const arg = (name: string) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const has = (name: string) => process.argv.includes(`--${name}`);
const setting: Settings = {
  model: has('model') ? arg('model')! : LIVE.model,
  effort: has('effort') ? (arg('effort') as Settings['effort']) : LIVE.effort,
  fast: has('model') ? has('fast') : LIVE.fast,
  thinking: has('thinking') ? (arg('thinking') as Settings['thinking']) : has('model') ? undefined : LIVE.thinking,
};

const told: string[] = [];
const times: number[] = [];
console.log(`## ${setting.model}, ${setting.effort}`);
for (const [i, latest] of (has('one') ? MEETING.slice(1, 2) : MEETING).entries()) {
  const started = performance.now();
  const raw = await askLive({ earlier: MEETING.slice(0, i).flat(), latest, told }, caller, setting);
  const seconds = (performance.now() - started) / 1000;
  times.push(seconds);
  const joke = raw && toJoke(raw, latest);
  if (joke) told.push(joke.pun);
  console.log(`${seconds.toFixed(1)}s ${joke ? 'OPENS' : 'shut '} [${raw?.funny ?? 'unsafe'}] "${raw?.said ?? ''}" -> ${raw?.pun || '(nothing)'} (${raw?.thing ?? ''})`);
}
times.sort((a, b) => a - b);
console.log(`median ${times[times.length >> 1]!.toFixed(1)}s, slowest ${times.at(-1)!.toFixed(1)}s`);

if (!has('one') && !has('model')) {
  const started = performance.now();
  const ending = await writeEnding({ transcript: MEETING.flat(), told }, caller);
  console.log(`## Ending ${((performance.now() - started) / 1000).toFixed(1)}s\n${JSON.stringify(ending, null, 2)}`);
}
