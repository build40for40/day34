import { describe, expect, it, vi } from 'vitest';
import type { Joke, PunRequest } from '../api-types';
import { Ears } from './ears';

const joke: Joke = { said: 'a leak in the roof', pun: 'A pun.', thing: 'man' };
const LINE = 'we should really sign the office lease this week';
const settle = () => new Promise((done) => setTimeout(done));

function ears(answers: (Joke | null | Error)[]) {
  const asked: PunRequest[] = [];
  const onJoke = vi.fn();
  let time = 0;
  const it = new Ears({
    onJoke,
    isFinal: (err) => err instanceof TypeError,
    now: () => time,
    async ask(request) {
      asked.push(request);
      const answer = answers.shift() ?? null;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { it, asked, onJoke, pass: (ms: number) => (time += ms) };
}

describe('Ears', () => {
  it('waits for enough words before asking', async () => {
    const { it: box, asked } = ears([]);
    box.hear('Right then.', 'A');
    await settle();
    expect(asked).toHaveLength(0);
    box.hear(LINE, 'B');
    await settle();
    expect(asked[0]?.latest).toEqual(['A: Right then.', `B: ${LINE}`]);
  });

  it('sends what it has already asked about as earlier', async () => {
    const { it: box, asked } = ears([null, null]);
    box.hear(LINE, 'A');
    await settle();
    box.hear('and somebody has to call the plumber about it', 'B');
    await settle();
    expect(asked[1]).toMatchObject({ earlier: [`A: ${LINE}`], latest: ['B: and somebody has to call the plumber about it'] });
  });

  it('stays quiet while a pun is waiting, then carries on', async () => {
    const { it: box, asked, onJoke } = ears([joke, null]);
    box.hear(LINE, 'A');
    await settle();
    expect(onJoke).toHaveBeenCalledWith(joke);
    box.hear(`${LINE} again`, 'A');
    await settle();
    expect(asked).toHaveLength(1);
    box.ready(joke.pun);
    await settle();
    expect(asked[1]).toMatchObject({ told: ['A pun.'], latest: [`A: ${LINE} again`] });
  });

  it('backs off after a failure and asks about the same lines again', async () => {
    const { it: box, asked, pass } = ears([new Error('down'), null]);
    box.hear(LINE, 'A');
    await settle();
    box.hear('one more thing', 'A');
    await settle();
    expect(asked).toHaveLength(1);
    pass(6000);
    box.hear('and another thing', 'A');
    await settle();
    expect(asked[1]?.latest).toHaveLength(3);
  });

  it('never asks again after a refusal', async () => {
    const { it: box, asked, pass } = ears([new TypeError('refused')]);
    box.hear(LINE, 'A');
    await settle();
    pass(60_000);
    box.hear(LINE, 'A');
    box.ready();
    await settle();
    expect(asked).toHaveLength(1);
  });

  it('says nothing after it has been stopped', async () => {
    const { it: box, onJoke } = ears([joke]);
    box.hear(LINE, 'A');
    box.stop();
    await settle();
    expect(onJoke).not.toHaveBeenCalled();
  });
});
