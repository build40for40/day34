# Pundora

Pundora, the pun app for meeting notes. Part of Day 34 of 40 for 40, built live on Twitch on Thursday 17 December 2026, a guest day with Nic, author of The Equity Estate. The problem is "Life needs more terrible puns". Work is tracked on the Superthread `day34` board, and the brief is the "Day 34 - plan & brief" page.

**Which repo is which:** Day 34 made two apps and the names cross over. This repo, `day34`, is Pundora. The `build40for40/pundora` repo is Wrapsody, the group chat recap app, which started out under the Pundora name and keeps its repo name so nobody's checkout breaks. Never rename either to match.

- **Form factor:** a web page that listens, at `pundora.com`.
- **Live at:** https://pundora.com/.
- **Licence:** MIT (`LICENSE`).

Shared 40 for 40 context, services and rules live in `../AGENTS.md`.

## Layout

A pnpm workspace, so the day can add artifacts without restructuring.

- `apps/landing`: the app. `src/client/` is the page (Vite, TypeScript), `public/img/` its pictures, and `src/worker.ts` the Cloudflare Worker `day34` behind `/api/*`. The listening code came from Day 25 (Pineapple).
- `brand/box.py`: makes the box picture with OpenAI, then cuts it into the lid, base and key the page animates. `brand/box.webp` is the photo it cuts up. The rest of Pundora's brand is in `brand/pundora/` in `build40for40/pundora`.
- `apps/`, `workers/` and `packages/`: where the day's other apps, Workers and shared code go.

`pnpm-workspace.yaml` lists the packages, the only lockfile is the root `pnpm-lock.yaml`, and the pnpm version is pinned in the root `package.json`. Run `pnpm install` from the root and `pnpm --filter <package> add <dep>` to add a dependency. Never npm or yarn, and never a `package-lock.json`. A new dependency with an install script needs an entry under `allowBuilds` in `pnpm-workspace.yaml`.

## Commands

- `pnpm typecheck` and `pnpm test`: CI runs both.
- `pnpm dev`: the page at http://localhost:8787/.
- `pnpm run deploy`: deploy the landing page as the `40for40` wrangler profile. CI does this on every push to `main`.
- Run wrangler as `pnpm --filter landing wrangler <args>`, never `npx wrangler`.

## CI and CD

`.github/workflows/ci.yml` runs on every PR and every push to `main`. PRs get a preview link in a comment once the Worker exists, which is after the first deploy. Pushes to `main` deploy the landing page. Deploys use the `CLOUDFLARE_API_TOKEN` organisation secret.

## The page

It's the product, not a marketing page, and it all fits on one screen with no scrolling.

1. "Start listening" turns on the microphone. `/api/session` hands out an AssemblyAI token, and the browser streams straight to AssemblyAI.
2. `ears.ts` asks `/api/pun` while people are still talking, about 20 times a minute. When there's a pun, the box rattles for half a second and opens by itself. The target is about two seconds after the sentence ends, and a pun about anything heard over five seconds ago is dropped. It gets less fussy as the seconds since the last pun go by, because ordinary meetings have no easy targets: try changes on `evals/ordinary.ts` as well as `evals/meeting.ts`.
3. "End the meeting" asks `/api/ending` for a pep talk, one last pun and notes to copy. Nothing is stored.

`writer.ts` asks Claude (`claude-opus-5-5`, fast mode, low effort) for the puns and the ending, with the prompts in `prompt.ts`. Sonnet 5.5 and Haiku 5.5 were no quicker and much less funny. OpenAI (`gpt-6.2-sol`, fast tier) answers whenever Claude won't. `ANTHROPIC_API_KEY` is the org secret. `OPENAI_API_KEY` is a secret on the Worker only, set by hand. `PUNS` in `wrangler.jsonc` switches all of it off.

**Don't get us locked out.** On 17 December 2026 Claude refused the first live prompt 42 times out of 50, and Sonnet 5.5 and Opus 5.5 were suspended for the whole organisation for an hour. The likely cause was a `drafts` list the model filled in before answering, because Claude declines prompts that want the working written out. The rewritten prompt was refused once in about 160 requests, for a reason we didn't catch. So:

- Never ask for drafts, reasoning, a scratchpad or an order to work in. A test checks this.
- Everything said goes through OpenAI's free moderation check first, and anything flagged is never sent on.
- A refusal is never sent to Claude again. OpenAI answers that one, and three in ten minutes rest Claude for ten minutes on that copy of the Worker. The reason goes in the Worker's logs.
- If OpenAI refuses as well, the page stops asking for the rest of that meeting.
- Try a new prompt or model with `pnpm --filter landing eval --one --model <model>` first. With `--model` there's no backup, so it stops at the first refusal.

The eight puns behind "Show me one" are handwritten, in `samples.ts`.

## The problem

Everyday writing is all business, and humour is what pulls you out of tunnel vision. Puns are patterns and AI is good at patterns, but the best pun depends on who's talking and what's going on.

There's no submission on the site for this one: it came out of the guest session, and the text above is drawn from the brief.

## What we're building

A pun app that works with meeting notes, in the spirit of Granola. The brief's version: puns in the summary, and a meeting that ends on one funny takeaway of about eight words. The details are still open.

`build40for40/pundora` already has a pun endpoint with a prompt and evals in `workers/api`, which is the place to look before writing a new one.

## Decided

Don't record architecture, design or tech choices here until the team has made them.

- Pundora lives in this repo and Wrapsody stays in `build40for40/pundora`.
- Both apps share one pun prompt, v0.3 of Nic's: `workers/api/src/prompt-v03.ts` in `build40for40/pundora`. Pundora uses `buildMeetingSystemPrompt()`. Change the pun rules there, never in a copy here.
- Chilli runs 0 to 3 and defaults to 1.
- The shared prompt is imported, not copied: `@pundora/api` in `apps/landing/package.json` is the `build40for40/pundora` repo pinned to a commit. Move the pin to pick up a new version.

## Still open

