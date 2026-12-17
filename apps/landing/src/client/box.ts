import type { Joke, Thing } from '../api-types';
import { chatter, crack } from './sound';

const ALT: Record<Thing, string> = {
  loaf: 'A loaf of bread in a blue paper crown',
  owl: 'A barn owl, wide awake',
  pint: 'A full pint',
  hands: 'Two hands pulling a cracker apart',
  ginger: 'A gingerbread man with a bite out of one leg',
  wave: 'A doorman waving',
  thumb: 'A giant thumb',
  man: 'A man in glasses with his head thrown back, laughing',
  woman: 'A woman groaning into her palm',
};
const SCENES = ['custard', 'violet', 'baize', 'tissue'] as const;
type Scene = (typeof SCENES)[number];
const LOGOS: Record<Scene, string> = { baize: 'green', custard: 'yellow', violet: 'lilac', tissue: 'white' };
const THEME: Record<Scene, string> = { baize: '#00804D', custard: '#FFE14D', violet: '#C3AEFF', tissue: '#E9ECEF' };
const SCRAPS = ['--port', '--paper', '--custard', '--violet'];
const SHUT_MS = 220;
const WIND_MS = 440;
const HOLD_MS = 620;
const RATTLE_MS = 500;
/** In a meeting the quote is up during the rattle, so the pun hardly has to wait. */
const QUICK_HOLD_MS = 120;

export const THINGS = Object.keys(ALT) as Thing[];

/** `shut` fidgets to be opened, `listen` sits still, and `ready` can't hold it in. */
export type Pose = 'shut' | 'listen' | 'ready' | 'think';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage');
const thing = $<HTMLImageElement>('thing');
const said = $('said');
const pun = $('pun');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, still.matches ? 0 : ms));
const img = (file: string) => `${import.meta.env.BASE_URL}img/${file}`;

let sceneIndex = -1;

export function preload(name: Thing): void {
  new Image().src = img(`${name}.webp`);
}

function scene(name: Scene): void {
  document.body.dataset.scene = name;
  $<HTMLImageElement>('logo').src = img(`pundora-on-${LOGOS[name]}.svg`);
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = THEME[name];
}

function throwScraps(): void {
  if (still.matches) return;
  $('scraps').replaceChildren(
    ...Array.from({ length: 18 }, (_, i) => {
      const scrap = document.createElement('i');
      const angle = Math.PI * (0.08 + 0.84 * (i / 17));
      const far = 24 + Math.random() * 26;
      scrap.style.cssText = `--w:${3 + Math.random() * 4}cqw;--c:var(${SCRAPS[i % SCRAPS.length]});--x:${Math.cos(angle) * far * 1.5}cqw;--y:${-Math.sin(angle) * far * 1.4}cqh;--r:${(Math.random() - 0.5) * 300}deg`;
      return scrap;
    }),
  );
}

export function say(line: string, big: string): void {
  said.textContent = line;
  pun.textContent = big;
}

const isOpen = () => stage.dataset.state === 'open';

async function shut(): Promise<void> {
  if (!isOpen()) return;
  stage.dataset.state = 'closing';
  await wait(SHUT_MS);
}

export async function pose(next: Pose): Promise<void> {
  await shut();
  thing.alt = '';
  stage.dataset.state = next;
}

/** Winds up, flies open and lands the line half a beat late. */
export async function open(joke: Joke): Promise<void> {
  await shut();
  thing.src = img(`${joke.thing}.webp`);
  thing.dataset.name = joke.thing;
  await thing.decode().catch(() => {});
  stage.dataset.state = 'wind';
  for (let t = 0; t < WIND_MS; t += 110) crack(t / 1000, 0.12);
  // Winding up also gives the browser time to put the new thing inside the box before it jumps out.
  await wait(WIND_MS);
  await jump(joke, HOLD_MS);
}

/** For a pun in the middle of a meeting: a quick rattle with the quote up, then straight out. */
export async function burst(joke: Joke): Promise<void> {
  await shut();
  thing.src = img(`${joke.thing}.webp`);
  thing.dataset.name = joke.thing;
  stage.dataset.state = 'ready';
  chatter();
  said.textContent = joke.said;
  pun.textContent = '';
  await Promise.all([wait(RATTLE_MS), thing.decode().catch(() => {})]);
  await jump(joke, QUICK_HOLD_MS);
}

async function jump(joke: Joke, hold: number): Promise<void> {
  sceneIndex = (sceneIndex + 1) % SCENES.length;
  scene(SCENES[sceneIndex]!);
  thing.alt = ALT[joke.thing];
  stage.dataset.state = 'open';
  throwScraps();
  crack();
  said.textContent = joke.said;
  pun.classList.remove('lands');
  pun.classList.add('held');
  pun.textContent = joke.pun;
  await wait(hold);
  pun.classList.remove('held');
  pun.classList.add('lands');
}
