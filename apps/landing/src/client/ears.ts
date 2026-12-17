import type { Joke, PunRequest } from '../api-types';

/** Fewer new words than this can't hold a pun and its setup. */
const MIN_WORDS = 7;
const EARLIER_LINES = 40;
const LATEST_LINES = 12;
/** A pun about something said longer ago than this has missed its moment. */
export const STALE_MS = 40_000;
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

/** Keeps the meeting so far, and asks for a pun whenever enough new has been said. One question at a time. */
export class Ears {
  readonly transcript: string[] = [];
  readonly told: string[] = [];
  private asked = 0;
  private asking: AbortController | null = null;
  private waiting = false;
  private quiet = false;
  private retryAt = 0;
  private readonly now: () => number;

  constructor(private readonly options: EarsOptions) {
    this.now = options.now ?? (() => performance.now());
  }

  hear(text: string, speaker: string | null): void {
    this.transcript.push(speaker ? `${speaker}: ${text}` : text);
    void this.consider();
  }

  /** The last pun has been opened or has gone stale, so look for the next one. */
  ready(told?: string): void {
    if (told) this.told.push(told);
    this.waiting = false;
    void this.consider();
  }

  stop(): void {
    this.waiting = true;
    this.asking?.abort();
  }

  private async consider(): Promise<void> {
    if (this.quiet || this.waiting || this.asking || this.now() < this.retryAt) return;
    const from = Math.max(this.asked, this.transcript.length - LATEST_LINES);
    const latest = this.transcript.slice(from);
    if (latest.join(' ').split(/\s+/).filter(Boolean).length < MIN_WORDS) return;

    const controller = new AbortController();
    this.asking = controller;
    const upTo = this.transcript.length;
    const since = this.now();
    let joke: Joke | null = null;
    try {
      joke = await this.options.ask(
        { earlier: this.transcript.slice(Math.max(0, from - EARLIER_LINES), from), latest, told: this.told.slice(-100) },
        controller.signal,
      );
      this.asked = upTo;
    } catch (err) {
      if (this.options.isFinal?.(err)) this.quiet = true;
      this.retryAt = this.now() + RETRY_MS;
    }
    this.asking = null;
    if (controller.signal.aborted) return;
    if (joke && this.now() - since < STALE_MS) {
      this.waiting = true;
      this.options.onJoke(joke);
    } else {
      void this.consider();
    }
  }
}
