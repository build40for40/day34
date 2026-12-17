# Pundora

Pundora, the pun app for meeting notes. Part of Day 34 of 40 for 40, built live on Twitch on Thursday 17 December 2026, a guest day with Nic, author of The Equity Estate. The problem is "Life needs more terrible puns". Work is tracked on the Superthread `day34` board, and the brief is the "Day 34 - plan & brief" page.

**Which repo is which:** Day 34 made two apps and the names cross over. This repo, `day34`, is Pundora. The `build40for40/pundora` repo is Wrapsody, the group chat recap app, which started out under the Pundora name and keeps its repo name so nobody's checkout breaks. Never rename either to match.

- **Form factor:** TBC.
- **Live at:** https://build40for40.com/day34/.
- **Licence:** MIT (`LICENSE`).

Shared 40 for 40 context, services and rules live in `../AGENTS.md`.

## Layout

A pnpm workspace, so the day can add artifacts without restructuring.

- `apps/landing`: the landing page, where you open Pundora's box and a pun jumps out. Plain HTML, CSS and JavaScript in `public/day34/`, served as static assets by a Cloudflare Worker named `day34`. The folder is named after the URL path so the files match it.
- `brand/box.py`: makes the box picture with OpenAI, then cuts it into the lid, base and key the page animates. `brand/box.webp` is the photo it cuts up. The rest of Pundora's brand is in `brand/pundora/` in `build40for40/pundora`.
- `apps/`, `workers/` and `packages/`: where the day's other apps, Workers and shared code go.

`pnpm-workspace.yaml` lists the packages, the only lockfile is the root `pnpm-lock.yaml`, and the pnpm version is pinned in the root `package.json`. Run `pnpm install` from the root and `pnpm --filter <package> add <dep>` to add a dependency. Never npm or yarn, and never a `package-lock.json`. A new dependency with an install script needs an entry under `allowBuilds` in `pnpm-workspace.yaml`.

## Commands

- `pnpm dev`: the landing page at http://localhost:8787/day34/.
- `pnpm run deploy`: deploy the landing page as the `40for40` wrangler profile. CI does this on every push to `main`.
- Run wrangler as `pnpm --filter landing wrangler <args>`, never `npx wrangler`.

## CI and CD

`.github/workflows/ci.yml` runs on every PR and every push to `main`. PRs get a preview link in a comment once the Worker exists, which is after the first deploy. Pushes to `main` deploy the landing page. Deploys use the `CLOUDFLARE_API_TOKEN` organisation secret.

## The page

The eight puns are written by hand, in `PUNS` in `box.js`. The box doesn't listen to anything or call the pun prompt yet, and the page says so. Change that copy when it can.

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

## Still open

- Form factor: desktop app, extension, plug-in or web page.
- Where the meeting notes come from.
- How this repo calls the shared prompt: through the `pundora-api` Worker, or by importing it.
