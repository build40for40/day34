export interface Env {
  ASSEMBLYAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  SESSION_LIMITER: RateLimit;
  PUN_LIMITER: RateLimit;
}
