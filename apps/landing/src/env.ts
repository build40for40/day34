export interface Env {
  ASSEMBLYAI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  /** "true" lets the box write puns. Anything else keeps it to listening. */
  PUNS?: string;
  SESSION_LIMITER: RateLimit;
  PUN_LIMITER: RateLimit;
}
