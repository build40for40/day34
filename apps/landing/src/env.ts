export interface Env {
  ASSEMBLYAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  /** "true" lets the box call Claude. Anything else keeps it to listening. */
  PUNS?: string;
  SESSION_LIMITER: RateLimit;
  PUN_LIMITER: RateLimit;
}
