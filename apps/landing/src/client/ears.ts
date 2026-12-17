import type { Joke, PunRequest } from '../api-types';

/** Fewer words than this can't hold a pun and its setup. */
const MIN_WORDS = 7;
/** How much more has to be said before asking again about a sentence that isn't finished. */
const MORE_WORDS = 4;
const EARLIER_LINES = 40;
const LATEST_LINES = 12;
/** Asking starts while people are still talking, so a new question can overtake a slow first one. */
const MAX_ASKING = 3;
/** A pun about something said longer ago than this has missed its moment. */
export const FRESH_MS = 5_000;
/** After this long without a pun, the box stops being fussy. Silence looks like it's broken. */
const KEEN_MS = 25_000;
/** After a failure, so a broken pun writer isn't asked again on every line. */
const RETRY_MS = 5_000;

export interface EarsOptions {
  ask(request: PunRequest, signal: AbortSignal): Promise<Joke | null>;
  /** A pun is ready. Nothing more is asked until `ready` is called. */
  onJoke(joke: Joke): void;
  /** True for a failure that asking again can't fix, so the box only listens from then on. */
  isFinal?(err: unknown): boolean;
  now?(): number;
}

interface Heard {
  text: string;
  at: number;
}

const split = (text: string) => text.split(/\s+/).filter(Boolean);
const ended = (text: string) => /[.?!]$/.test(text);
/** Shows the pun writer that there's more of this sentence to come. */
const unfinished = (text: string) => (ended(text) ? text : `${text.replace(/,$/, '')}…`);
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Keeps the meeting so far, and looks for puns in it as it's said. */
export class Ears {
  readonly transcript: string[] = [];
  readonly told: string[] = [];
  /** Finished lines nobody has looked for a pun in yet. */
  private fresh: Heard[] = [];
  /** The sentence being said, and how many of its words have been asked about or already joked about. */
  private saying = '';
  private askedWords = 0;
  private askedEnded = false;
  private usedWords = 0;
  /** Everything heard lately and when, to work out how old a quote is. */
  private recent: Heard[] = [];
  private asking = new Set<AbortController>();
  private waiting = false;
  private stopped = false;
  private retryAt = 0;
  private quietSince: number;
  private readonly now: () => number;

  constructor(private readonly options: EarsOptions) {
    this.now = options.now ?? (() => performance.now());
    this.quietSince = this.now();
  }

  /** The sentence so far. Each call replaces the last one. */
  hearPart(text: string): void {
    this.saying = text;
    this.remember(text);
    // It usually puts the full stop in when somebody pauses, which is the moment to ask.
    const more = split(text).length - this.askedWords;
    if (more >= MORE_WORDS || (ended(text) && (more > 0 || !this.askedEnded))) this.consider();
  }

  /** A finished sentence. */
  hear(text: string, speaker: string | null): void {
    const name = speaker ? `${speaker}: ` : '';
    this.transcript.push(name + text);
    this.remember(text);
    const words = split(text);
    const rest = words.slice(this.usedWords).join(' ');
    const alreadyAsked = this.askedEnded && words.length <= this.askedWords;
    this.saying = '';
    this.askedWords = this.usedWords = 0;
    this.askedEnded = false;
    if (!rest || alreadyAsked) return;
    this.fresh.push({ text: name + rest, at: this.now() });
    this.consider();
  }

  /** The box has shut, so look for the next pun. Anything said while it was open and is now old news is skipped. */
  ready(): void {
    this.waiting = false;
    this.quietSince = this.now();
    this.fresh = this.fresh.filter(({ at }) => this.now() - at < FRESH_MS);
    this.consider();
  }

  stop(): void {
    this.stopped = true;
    this.abort();
  }

  private abort(): void {
    for (const controller of this.asking) controller.abort();
    this.asking.clear();
  }

  private remember(text: string): void {
    const at = this.now();
    this.recent = this.recent.filter((heard) => at - heard.at < 60_000);
    this.recent.push({ text: plain(text), at });
  }

  /** How long ago the words the pun answers were first heard. */
  private age(quote: string, asked: number): number {
    const words = plain(quote);
    return this.now() - (this.recent.find(({ text }) => text.includes(words))?.at ?? asked);
  }

  /** True when the sentence carried on after the quote, so the pun answers something nobody said. */
  private cutOff(quote: string, part: string): boolean {
    const words = plain(quote);
    if (!part || !plain(part).endsWith(words)) return false;
    return !this.recent.findLast(({ text }) => text.includes(words))?.text.endsWith(words);
  }

  private consider(): void {
    if (this.stopped || this.waiting || this.asking.size >= MAX_ASKING || this.now() < this.retryAt) return;
    const part = split(this.saying).slice(this.usedWords).join(' ');
    const lines = this.fresh.slice(-LATEST_LINES);
    const latest = [...lines.map(({ text }) => text), ...(part ? [unfinished(part)] : [])];
    if (split(latest.join(' ')).length < MIN_WORDS) return;
    void this.ask(latest, this.fresh, split(this.saying).length);
  }

  private async ask(latest: string[], lines: Heard[], sayingWords: number): Promise<void> {
    const controller = new AbortController();
    const asked = this.now();
    const before = this.transcript.length - lines.length;
    const part = this.saying;
    const inPart = part !== '';
    const turn = this.transcript.length;
    this.asking.add(controller);
    this.fresh = [];
    this.askedWords = inPart ? sayingWords : 0;
    this.askedEnded = ended(part);

    let joke: Joke | null = null;
    try {
      joke = await this.options.ask(
        { earlier: this.transcript.slice(Math.max(0, before - EARLIER_LINES), before), latest, told: this.told.slice(-100), keen: asked - this.quietSince >= KEEN_MS },
        controller.signal,
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      if (this.options.isFinal?.(err)) return this.stop();
      this.retryAt = this.now() + RETRY_MS;
      this.fresh = [...lines, ...this.fresh];
      if (this.transcript.length === turn) {
        this.askedWords = 0;
        this.askedEnded = false;
      }
    }
    if (controller.signal.aborted) return;
    this.asking.delete(controller);

    if (joke && this.age(joke.said, asked) < FRESH_MS && !this.cutOff(joke.said, part)) {
      this.waiting = true;
      this.told.push(joke.pun);
      // Whatever is left of this sentence can still be funny, but not the part that just was.
      if (inPart && this.transcript.length === turn) this.usedWords = sayingWords;
      this.abort();
      this.options.onJoke(joke);
    } else if (split(this.saying).length - this.askedWords >= MORE_WORDS || this.fresh.length) {
      this.consider();
    }
  }
}
