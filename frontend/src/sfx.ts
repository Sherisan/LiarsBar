// Synthesised sound effects via the Web Audio API — no audio files needed.
// Layered under the spoken voice narration. A single master toggle controls
// both SFX and voice.

import { setVoiceEnabled } from './voice';

let enabled = true;
let ctx: AudioContext | null = null;

const supported = typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window);

function ac(): AudioContext | null {
  if (!supported) return null;
  if (!ctx) {
    const Ctor = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext);
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function soundSupported() { return supported; }
export function isSoundEnabled() { return enabled; }
export function setSoundEnabled(v: boolean) {
  enabled = v;
  setVoiceEnabled(v);
  if (v) ac(); // unlock audio on the enabling gesture
}

function noiseBuffer(c: AudioContext, seconds: number) {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function env(c: AudioContext, node: AudioNode, peak: number, attack: number, decay: number) {
  const g = c.createGain();
  const t = c.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  node.connect(g);
  g.connect(c.destination);
  return g;
}

export function sfxCardFlick() {
  const c = ac(); if (!enabled || !c) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 0.18);
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.setValueAtTime(1200, c.currentTime);
  bp.frequency.exponentialRampToValueAtTime(4200, c.currentTime + 0.16);
  src.connect(bp);
  env(c, bp, 0.25, 0.005, 0.16);
  src.start();
}

export function sfxClick() {
  // empty chamber: a sharp metallic tick
  const c = ac(); if (!enabled || !c) return;
  const o = c.createOscillator();
  o.type = 'square'; o.frequency.setValueAtTime(2400, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(600, c.currentTime + 0.05);
  env(c, o, 0.18, 0.001, 0.06);
  o.start(); o.stop(c.currentTime + 0.08);
}

export function sfxGunshot() {
  const c = ac(); if (!enabled || !c) return;
  // noise crack
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c, 0.4);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(2600, c.currentTime);
  lp.frequency.exponentialRampToValueAtTime(200, c.currentTime + 0.3);
  n.connect(lp);
  env(c, lp, 0.9, 0.001, 0.35);
  n.start();
  // low thump
  const o = c.createOscillator();
  o.type = 'sine'; o.frequency.setValueAtTime(140, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.25);
  env(c, o, 0.7, 0.001, 0.3);
  o.start(); o.stop(c.currentTime + 0.35);
}

export function sfxChip() {
  const c = ac(); if (!enabled || !c) return;
  [880, 1320].forEach((f, i) => {
    const o = c.createOscillator();
    o.type = 'triangle'; o.frequency.setValueAtTime(f, c.currentTime + i * 0.05);
    env(c, o, 0.12, 0.001, 0.07);
    o.start(c.currentTime + i * 0.05); o.stop(c.currentTime + i * 0.05 + 0.09);
  });
}

export function sfxWin() {
  const c = ac(); if (!enabled || !c) return;
  [523, 659, 784, 1047].forEach((f, i) => {
    const o = c.createOscillator();
    o.type = 'sine'; o.frequency.setValueAtTime(f, c.currentTime + i * 0.09);
    env(c, o, 0.16, 0.005, 0.18);
    o.start(c.currentTime + i * 0.09); o.stop(c.currentTime + i * 0.09 + 0.2);
  });
}
