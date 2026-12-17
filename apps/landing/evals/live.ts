/**
 * Runs the made-up meeting through the live pun writer and prints what it found and how long it took.
 * ANTHROPIC_API_KEY=... pnpm --filter landing eval [--compare]
 */
import { LIVE, RefusalError, askLive, toJoke, writeEnding, type LiveSettings } from '../src/claude';
import { MEETING } from './meeting';

const key = process.env.ANTHROPIC_API_KEY;
if (!key) throw new Error('Set ANTHROPIC_API_KEY.');

const settings: LiveSettings[] = process.argv.includes('--compare')
  ? [
      LIVE,
      { model: 'claude-sonnet-5-5', thinking: { type: 'adaptive' }, effort: 'low' },
      { model: 'claude-opus-5-5', thinking: { type: 'adaptive' }, effort: 'low' },
      { model: 'claude-haiku-5-5', thinking: { type: 'adaptive' }, effort: 'low' },
      { model: 'claude-haiku-5-5', thinking: { type: 'disabled' }, effort: 'low' },
    ]
  : [LIVE];

for (const setting of settings) {
  console.log(`\n## ${setting.model}, ${setting.thinking.type}, ${setting.effort}`);
  const told: string[] = [];
  const times: number[] = [];
  for (const [i, latest] of MEETING.entries()) {
    const request = { earlier: MEETING.slice(0, i).flat(), latest, told };
    const started = performance.now();
    try {
      const raw = await askLive(request, key, setting);
      const ms = performance.now() - started;
      times.push(ms);
      const joke = toJoke(raw, latest);
      if (joke) told.push(joke.pun);
      console.log(`${(ms / 1000).toFixed(1)}s ${joke ? 'OPENS' : 'shut '} [${raw.funny}] "${raw.said}" -> ${raw.pun || '(nothing)'} (${raw.thing})`);
    } catch (err) {
      if (err instanceof RefusalError) throw err;
      console.log(`failed: ${err instanceof Error ? `${err.name} ${err.message}` : err}`);
    }
  }
  times.sort((a, b) => a - b);
  if (times.length) console.log(`median ${(times[times.length >> 1]! / 1000).toFixed(1)}s, slowest ${(times.at(-1)! / 1000).toFixed(1)}s`);
}

for (const model of process.argv.includes('--compare') ? ['claude-sonnet-5-5', 'claude-opus-5-5'] : [undefined]) {
  const started = performance.now();
  try {
    const ending = await writeEnding({ transcript: MEETING.flat(), told: [] }, key, model);
    console.log(`\n## Ending ${model ?? ''} ${((performance.now() - started) / 1000).toFixed(1)}s\n${JSON.stringify(ending, null, 2)}`);
  } catch (err) {
    if (err instanceof RefusalError) throw err;
    console.log(`\n## Ending ${model ?? ''} failed: ${err instanceof Error ? `${err.name} ${err.message}` : err}`);
  }
}
