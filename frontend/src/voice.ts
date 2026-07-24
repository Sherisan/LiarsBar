// Lightweight wrapper over the browser SpeechSynthesis API so players' claims
// and table events are spoken aloud. Each seat gets a slightly different
// pitch/voice for character. Degrades silently where speech isn't available.

let enabled = true;
let voices: SpeechSynthesisVoice[] = [];

const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

function loadVoices() {
  if (supported) voices = window.speechSynthesis.getVoices();
}
if (supported) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function voiceSupported() {
  return supported;
}

export function setVoiceEnabled(v: boolean) {
  enabled = v;
  if (!v) cancelSpeech();
}
export function isVoiceEnabled() {
  return enabled;
}

export function speak(text: string, seatIndex = 0) {
  if (!enabled || !supported || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  // Prefer English voices; vary per seat for a bit of personality.
  const pool = voices.filter((v) => v.lang.startsWith('en'));
  const pick = (pool.length ? pool : voices);
  if (pick.length) u.voice = pick[seatIndex % pick.length];
  u.pitch = 0.85 + ((seatIndex * 0.35) % 0.9);
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}

export function cancelSpeech() {
  if (supported) window.speechSynthesis.cancel();
}

const NUM = ['zero', 'one', 'two', 'three'];
export function numWord(n: number) {
  return NUM[n] ?? String(n);
}
