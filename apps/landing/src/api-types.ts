export interface Utterance {
  text: string;
  startMs: number;
  endMs: number;
}

export interface SessionResponse {
  token: string;
  maxSessionSeconds: number;
  websocketUrl: string;
  /** False while the box can listen but can't write puns. */
  puns: boolean;
}

/** The brand's cut-outs that can jump out of the box. `man` and `woman` are for when nothing else fits. */
export const THINGS = ['loaf', 'owl', 'pint', 'hands', 'ginger', 'wave', 'thumb', 'man', 'woman'] as const;
export type Thing = (typeof THINGS)[number];

export interface Joke {
  /** What somebody said, word for word. */
  said: string;
  pun: string;
  thing: Thing;
}

export interface PunRequest {
  /** Said before, for callbacks. */
  earlier: string[];
  /** Said since the last time we asked. The pun answers one of these. */
  latest: string[];
  /** Puns already told in this meeting. */
  told: string[];
  /** Seconds since the last pun. The longer it is, the less fussy the box gets. */
  quiet?: number;
}

export interface PunResponse {
  /** Null most of the time: a shut box beats a weak pun. */
  joke: Joke | null;
}

export interface EndingRequest {
  transcript: string[];
  told: string[];
}

export interface EndingResponse {
  summary: string;
  pepTalk: string;
  /** Null when nothing was good enough. */
  finalPun: string | null;
  thing: Thing;
}

export interface ApiError {
  error: string;
}
