import { currentAudioContext, primeAudio } from './audio';

let on = true;

export const soundOn = () => on;

export function toggleSound(): boolean {
  on = !on;
  if (on) {
    primeAudio();
    crack(0, 0.2);
  }
  return on;
}

/** A cracker snap, or quieter, a clack of teeth: a very short burst of noise that dies away fast. */
export function crack(delay = 0, loudness = 0.35): void {
  const audio = currentAudioContext();
  if (!on || !audio || audio.state !== 'running') return;
  const length = Math.round(audio.sampleRate * 0.16);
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

/** Teeth chattering: the box has a pun and is about to let it out. */
export function chatter(): void {
  for (let i = 0; i < 4; i++) crack(i * 0.11, 0.1);
}
