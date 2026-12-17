// What's in the box. `said` is the line somebody says in a meeting, and `pun` is what comes out.
// These are written by hand. The box doesn't listen to anything yet.
const PUNS = [
  { thing: 'loaf', alt: 'A loaf of bread in a blue paper crown', said: 'We need more dough before March.', pun: "Then we'd better prove ourselves." },
  { thing: 'owl', alt: 'A barn owl, wide awake', said: "Who's doing the midnight launch?", pun: 'Fine. Owl do it.' },
  { thing: 'pint', alt: 'A full pint', said: "I'd just like to make one last point.", pun: 'Make mine a pint.' },
  { thing: 'hands', alt: 'Two hands pulling a cracker apart', said: 'Can both teams pull together on this?', pun: "Yes. It'll be a cracker." },
  { thing: 'ginger', alt: 'A gingerbread man with a bite out of one leg', said: 'Are we happy with the budget?', pun: "It hasn't a leg to stand on." },
  { thing: 'wave', alt: 'A doorman waving', said: 'The new starters get here on Monday.', pun: "Lovely. That's the first wave." },
  { thing: 'thumb', alt: 'A giant thumb', said: 'Do we have a rough timeline?', pun: 'Only as a rule of thumb.' },
  { thing: 'woman', alt: 'A woman groaning into her palm', said: 'I wrote forty puns for the away day.', pun: "We've got to hand it to you." },
];
const SCENES = ['custard', 'violet', 'baize', 'tissue'];
const LOGOS = { baize: 'green', custard: 'yellow', violet: 'lilac', tissue: 'white' };
const THEME = { baize: '#00804D', custard: '#FFE14D', violet: '#C3AEFF', tissue: '#E9ECEF' };
const SCRAPS = ['--port', '--paper', '--custard', '--violet'];
const SHUT_MS = 220;
const WIND_MS = 440;
const HOLD_MS = 620;

const $ = (id) => document.getElementById(id);
const stage = $('stage'), thing = $('thing'), said = $('said'), pun = $('pun'), note = $('note'), open = $('open'), sound = $('sound');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((done) => setTimeout(done, still.matches ? 0 : ms));

let next = 0;
let busy = false;
let audio = null;

const src = (name) => `/day34/img/${name}.webp`;

function load(i) {
  thing.src = src(PUNS[i].thing);
  thing.dataset.name = PUNS[i].thing;
  thing.alt = '';
  if (PUNS[i + 1]) new Image().src = src(PUNS[i + 1].thing);
}

function scene(name) {
  document.body.dataset.scene = name;
  $('logo').src = `/day34/img/pundora-on-${LOGOS[name]}.svg`;
  document.querySelector('meta[name="theme-color"]').content = THEME[name];
}

function bang() {
  if (!still.matches) {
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
  if (audio) crack();
}

/** A cracker snap, or quieter, a clack of teeth: a very short burst of noise that dies away fast. */
function crack(delay = 0, loudness = 0.35) {
  const length = audio.sampleRate * 0.16;
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.09));
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  gain.gain.value = loudness;
  source.buffer = buffer;
  source.connect(gain).connect(audio.destination);
  source.start(audio.currentTime + delay);
}

async function pull() {
  if (busy) return;
  busy = true;

  if (stage.dataset.state === 'empty') next = 0;
  if (stage.dataset.state !== 'shut') {
    stage.dataset.state = 'closing';
    await wait(SHUT_MS);
  }

  if (next === PUNS.length) {
    scene('baize');
    thing.removeAttribute('src');
    thing.alt = '';
    stage.dataset.state = 'empty';
    said.textContent = "That's the lot. All that's left at the bottom is hope.";
    await reveal('Hope you liked them.');
    note.textContent = "Same as the old story, with better jokes. It's a low bar.";
    open.textContent = 'Start again';
    busy = false;
    return;
  }

  const i = next++;
  const joke = PUNS[i];
  load(i);
  await thing.decode().catch(() => {});
  stage.dataset.state = 'wind';
  if (audio) for (let t = 0; t < WIND_MS; t += 110) crack(t / 1000, 0.12);
  // Winding up also gives the browser time to put the new thing inside the box before it jumps out.
  await wait(WIND_MS);
  scene(SCENES[i % SCENES.length]);
  thing.alt = joke.alt;
  stage.dataset.state = 'open';
  bang();
  said.textContent = `“${joke.said}”`;
  await reveal(joke.pun);
  note.textContent = `Pun ${i + 1} of ${PUNS.length}`;
  open.textContent = next === PUNS.length ? "See what's left" : 'Next groan';
  busy = false;
}

async function reveal(text) {
  pun.classList.remove('lands');
  pun.classList.add('held');
  pun.textContent = text;
  await wait(HOLD_MS);
  pun.classList.remove('held');
  pun.classList.add('lands');
}

open.addEventListener('click', pull);
$('tap').addEventListener('click', pull);
sound.addEventListener('click', () => {
  const on = !audio;
  if (on) {
    audio = new AudioContext();
    crack();
  } else {
    audio.close();
    audio = null;
  }
  sound.textContent = on ? 'Sound on' : 'Sound off';
});

load(0);
