import './style.css';
import type { EndingResponse, Joke } from '../api-types';
import { Refused, requestEnding, requestPun, startSession } from './api';
import { ListeningError, primeAudio, startListening, type Listening } from './audio';
import { $, open, pose, preload, say } from './box';
import { Ears, STALE_MS } from './ears';
import { SAMPLES } from './samples';
import { chatter, soundOn, toggleSound } from './sound';

/** How long a pun stays up before the box shuts itself and listens again. */
const SHOW_MS = 14_000;
const HEARD_CHARS = 90;
const PRIVACY = "AssemblyAI types up what it hears and OpenAI writes the puns. We don't save any of it.";

const primary = $<HTMLButtonElement>('primary');
const secondary = $<HTMLButtonElement>('secondary');
const note = $('note');

interface Action {
  label: string;
  run(): unknown;
}

let listening: Listening | null = null;
let ears: Ears | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let puns = true;
let sample = 0;
/** Bumped whenever the screen changes hands, so slow work can tell it has been overtaken. */
let turn = 0;

function buttons(first: Action | null, second: Action | null): void {
  for (const [button, action] of [[primary, first], [secondary, second]] as const) {
    button.hidden = !action;
    button.textContent = action?.label ?? '';
    button.onclick = action ? () => void action.run() : null;
  }
  const tap = first ?? second;
  $('tap').onclick = first && tap ? () => void tap.run() : null;
}

const start: Action = { label: 'Start listening', run: listen };
const peek: Action = { label: 'Show me one', run: showSample };
const end: Action = { label: 'End the meeting', run: finish };

function idle(line = "Pandora's box had all the world's misery in it. This one's worse.", big = 'You said it. We made it punderful.', why = PRIVACY): void {
  turn++;
  void pose('shut');
  say(line, big);
  note.textContent = why;
  buttons(start, peek);
}

async function showSample(): Promise<void> {
  primeAudio();
  const joke = SAMPLES[sample++ % SAMPLES.length]!;
  buttons(start, null);
  note.textContent = "We wrote that one earlier. Turn it on and you'll get your own.";
  await open({ ...joke, said: `“${joke.said}”` });
  if (!listening && primary.textContent === start.label && !primary.disabled) buttons(start, { ...peek, label: 'Another' });
  preload(SAMPLES[sample % SAMPLES.length]!.thing);
}

async function listen(): Promise<void> {
  // Before any await, or Safari keeps the sound locked.
  primeAudio();
  const mine = ++turn;
  buttons(null, null);
  void pose('listen');
  say('Say yes to the microphone.', 'Just clearing its ears.');
  note.textContent = PRIVACY;

  const box = new Ears({
    ask: async (request, signal) => (await requestPun(request, signal)).joke,
    onJoke: (joke) => rattle(joke),
    isFinal: (err) => err instanceof Refused,
  });
  try {
    const session = await startListening({
      connect: async () => {
        const { token, websocketUrl, puns: writing } = await startSession();
        puns = writing;
        if (!puns) box.stop();
        return { token, wsUrl: websocketUrl };
      },
      onUtterance: ({ text }, speaker) => {
        box.hear(text, speaker);
        heard(text);
      },
      onInterim: (text) => text && heard(text),
      onError: stumble,
    });
    if (mine !== turn) return void session.stop();
    listening = session;
    ears = box;
    allEars();
  } catch (err) {
    if (mine === turn) idle('Well, this is awkward.', "It can't hear a thing.", err instanceof Error ? err.message : PRIVACY);
  }
}

/** The last few words it heard, so you can see that it's working. */
function heard(text: string): void {
  if (!listening && !ears) return;
  note.textContent = text.length > HEARD_CHARS ? `…${text.slice(-HEARD_CHARS).replace(/^\S*\s/, '')}` : text;
}

function allEars(): void {
  turn++;
  clearTimeout(timer);
  void pose('listen');
  if (puns) {
    say("Carry on. It'll rattle when it's got one.", "It's all ears.");
    buttons(null, end);
  } else {
    say("It can hear you, but it can't make puns yet. We're fixing that now.", "It's all ears.");
    buttons(null, { label: 'Stop listening', run: reset });
  }
}

function rattle(joke: Joke): void {
  turn++;
  preload(joke.thing);
  void pose('ready');
  say('Somebody just said something.', "It's got one.");
  buttons({ label: 'Open it', run: () => tell(joke) }, end);
  chatter();
  clearTimeout(timer);
  timer = setTimeout(() => {
    allEars();
    ears?.ready();
  }, STALE_MS);
}

async function tell(joke: Joke): Promise<void> {
  const mine = ++turn;
  clearTimeout(timer);
  buttons(null, end);
  await open({ ...joke, said: `“${joke.said}”` });
  if (mine !== turn) return;
  const done = () => {
    allEars();
    ears?.ready(joke.pun);
  };
  buttons({ label: 'Shut it', run: done }, end);
  timer = setTimeout(done, SHOW_MS);
}

function stumble(error: ListeningError): void {
  if (!listening) return;
  turn++;
  clearTimeout(timer);
  void pose('listen');
  say(error.message, error.resumable ? "It's gone a bit deaf." : "That's all it heard.");
  if (error.resumable) {
    buttons({ label: 'Carry on', run: () => listening?.resume().then(() => { allEars(); ears?.ready(); }, () => {}) }, end);
  } else if (puns && ears?.transcript.length) {
    buttons({ label: 'Get the last word', run: finish }, { label: 'Start again', run: reset });
  } else {
    reset();
  }
}

function reset(): void {
  clearTimeout(timer);
  ears?.stop();
  void listening?.stop();
  ears = listening = null;
  idle();
}

async function finish(): Promise<void> {
  const box = ears;
  const mine = ++turn;
  clearTimeout(timer);
  box?.stop();
  buttons(null, null);
  void pose('think');
  say("That's a wrap.", "It's chewing it over.");
  note.textContent = 'One pun to go home with. This takes a few seconds.';
  // Stopping first lets the last sentence arrive.
  await listening?.stop();
  listening = null;
  if (!box?.transcript.length) {
    ears = null;
    return idle("Nobody said anything, so there's nothing to work with.", 'Best meeting ever.');
  }
  try {
    const ending = await requestEnding({ transcript: box.transcript.slice(-3000), told: box.told.slice(-100) });
    if (mine !== turn) return;
    await open({ said: ending.pepTalk, pun: ending.finalPun ?? "That's your lot.", thing: ending.thing });
    ears = null;
    note.textContent = "The summary, the pep talk and every pun. Copy them now, because we don't save them.";
    buttons({ label: 'Copy the notes', run: () => copy(notes(ending, box.told)) }, { label: 'Start again', run: reset });
  } catch (err) {
    if (mine !== turn) return;
    void pose('listen');
    say(err instanceof Error ? err.message : 'Something broke on our side.', "It's lost for words.");
    note.textContent = 'What it heard is still here, so you can have another go.';
    buttons({ label: 'Try again', run: finish }, { label: 'Start again', run: reset });
  }
}

function notes(ending: EndingResponse, told: string[]): string {
  return [
    'Summary',
    ending.summary,
    '',
    ...(told.length ? ['Puns, sorry', ...told.map((line) => `• ${line}`), ''] : []),
    'The last word',
    [ending.pepTalk, ending.finalPun].filter(Boolean).join(' '),
    '',
    'From Pundora, https://pundora.com/',
  ].join('\n');
}

async function copy(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    primary.textContent = 'Copied';
  } catch {
    note.textContent = "Your browser wouldn't let us copy that.";
  }
}

$('sound').onclick = () => {
  toggleSound();
  $('sound').textContent = soundOn() ? 'Sound on' : 'Sound off';
};

idle();
preload(SAMPLES[0]!.thing);
