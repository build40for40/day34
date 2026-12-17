/**
 * Runs the made-up meeting through the live pun writer, one line at a time, and stops dead at the first refusal.
 * OPENAI_API_KEY=... pnpm --filter landing eval [--one] [--slow] [--model gpt-6-luna --effort none]
 */
import { LIVE, askLive, toJoke, writeEnding, type Settings } from '../src/writer';
import { MEETING } from './meeting';

const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) throw new Error('Set OPENAI_API_KEY.');
const caller = { apiKey, visitor: 'pundora-eval' };
const arg = (name: string) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const has = (name: string) => process.argv.includes(`--${name}`);
const setting: Settings = {
  model: has('model') ? arg('model')! : LIVE.model,
  effort: has('effort') ? (arg('effort') as Settings['effort']) : LIVE.effort,
  fast: !has('slow'),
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

if (!has('one')) {
  const started = performance.now();
  const ending = await writeEnding({ transcript: MEETING.flat(), told }, caller);
  console.log(`## Ending ${((performance.now() - started) / 1000).toFixed(1)}s\n${JSON.stringify(ending, null, 2)}`);
}
