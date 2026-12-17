import { describe, expect, it, vi } from 'vitest';
import type { Joke, PunRequest } from '../api-types';
import { Ears } from './ears';

const joke: Joke = { said: 'a leak in the roof', pun: 'A pun.', thing: 'man' };
const LINE = 'we should really sign the office lease this week';
const QUOTED = 'there is a leak in the roof over reception';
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

  it('stays quiet while the box is open, then skips what has gone stale', async () => {
    const { it: box, asked, onJoke, pass } = ears([joke, null]);
    box.hear(QUOTED, 'A');
    await settle();
    expect(onJoke).toHaveBeenCalledWith(joke);
    box.hear(`${LINE} at the start`, 'A');
    pass(10_000);
    box.hear(`${LINE} just now`, 'A');
    await settle();
    expect(asked).toHaveLength(1);
    box.ready();
    await settle();
    expect(asked[1]).toMatchObject({ told: ['A pun.'], latest: [`A: ${LINE} just now`] });
  });

  it('asks while somebody is still talking, and not again when the sentence ends the same', async () => {
    const { it: box, asked } = ears([null, null]);
    box.hearPart('we should');
    box.hearPart(LINE);
    box.hearPart(`${LINE}.`);
    box.hearPart(`${LINE}.`);
    await settle();
    expect(asked.map((request) => request.latest)).toEqual([[`${LINE}…`], [`${LINE}.`]]);
    box.hear(`${LINE}.`, 'A');
    await settle();
    expect(asked).toHaveLength(2);
  });

  it('asks about the whole sentence when the end is new', async () => {
    const { it: box, asked } = ears([null, null]);
    box.hearPart(LINE);
    await settle();
    box.hear(`${LINE} or next`, 'A');
    await settle();
    expect(asked[1]?.latest).toEqual([`A: ${LINE} or next`]);
  });

  it('never jokes about the same part of a sentence twice', async () => {
    const { it: box, asked, onJoke } = ears([joke, null]);
    box.hearPart(QUOTED);
    await settle();
    expect(onJoke).toHaveBeenCalledOnce();
    box.ready();
    box.hear(`${QUOTED} and then we should all go out for lunch`, 'A');
    await settle();
    expect(asked[1]?.latest).toEqual(['A: and then we should all go out for lunch']);
  });

  it('drops a pun about half a sentence once the rest has been said', async () => {
    const onJoke = vi.fn();
    const answers: ((joke: Joke | null) => void)[] = [];
    const box = new Ears({ onJoke, now: () => 0, ask: () => new Promise((done) => answers.push(done)) });
    box.hearPart('I think that there is a leak in the roof.');
    box.hearPart('I think that there is a leak in the roof garden');
    answers[0]!(joke);
    await settle();
    expect(onJoke).not.toHaveBeenCalled();
  });

  it('drops a pun about something said more than five seconds ago', async () => {
    const onJoke = vi.fn();
    let time = 0;
    let answer!: (joke: Joke) => void;
    const box = new Ears({ onJoke, now: () => time, ask: () => new Promise((done) => (answer = done)) });
    box.hear(QUOTED, 'A');
    time = 5_500;
    answer(joke);
    await settle();
    expect(onJoke).not.toHaveBeenCalled();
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
    expect(asked[1]?.earlier).toHaveLength(0);
  });

  it('gets less fussy when there has been no pun for a while', async () => {
    const { it: box, asked, pass } = ears([null, joke, null]);
    box.hear(LINE, 'A');
    await settle();
    pass(26_000);
    box.hear(QUOTED, 'A');
    await settle();
    box.ready();
    box.hear(`${LINE} again`, 'A');
    await settle();
    expect(asked.map((request) => request.keen)).toEqual([false, true, false]);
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
    box.hear(QUOTED, 'A');
    box.stop();
    await settle();
    expect(onJoke).not.toHaveBeenCalled();
  });
});
