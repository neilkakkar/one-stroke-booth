// Small parts that the three prototypes share: random numbers with a seed, sound, number text, storage.

/** A random number source with a seed, so a test can repeat a level. */
export function rng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}
export const pick = (rand, list) => list[Math.floor(rand() * list.length)];
export const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const shuffle = (rand, list) => { const copy = [...list]; for (let index = copy.length - 1; index > 0; index -= 1) { const other = Math.floor(rand() * (index + 1)); [copy[index], copy[other]] = [copy[other], copy[index]]; } return copy; };

/** 1234 -> "1,234", 1234567 -> "1.23M". */
export function big(value) {
  if (value < 100000) return Math.round(value).toLocaleString('en');
  const units = ['k', 'M', 'B', 'T', 'Qa', 'Qi'];
  let unit = -1;
  let rest = value;
  while (rest >= 1000 && unit < units.length - 1) { rest /= 1000; unit += 1; }
  return `${rest >= 100 ? Math.round(rest) : rest.toFixed(rest >= 10 ? 1 : 2)}${units[unit]}`;
}

export const store = {
  get(key, fallback) { try { const text = localStorage.getItem(key); return text === null ? fallback : JSON.parse(text); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the game works with no storage */ } },
};

/** Sound made in the browser, with no files. Silent until the first touch, as browsers require. */
export const sound = (() => {
  let context = null;
  let on = store.get('steam-proto:sound', true);
  const ready = () => {
    if (!on) return null;
    if (!context) { const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return null; context = new Audio(); }
    if (context.state === 'suspended') context.resume();
    return context;
  };
  function tone(frequency, length = 0.08, type = 'triangle', volume = 0.1, delay = 0) {
    const audio = ready();
    if (!audio) return;
    const start = audio.currentTime + delay;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }
  function noise(length = 0.25, volume = 0.18) {
    const audio = ready();
    if (!audio) return;
    const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * length), audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length) ** 2;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    gain.gain.value = volume;
    source.buffer = buffer;
    source.connect(gain).connect(audio.destination);
    source.start();
  }
  return {
    tone,
    noise,
    /** A note that goes up with `step`: the sound of a count that grows. */
    step: (step, volume = 0.09) => tone(196 * 2 ** (Math.min(step, 40) / 12), 0.09, 'triangle', volume),
    win: () => [0, 4, 7, 12].forEach((note, index) => tone(392 * 2 ** (note / 12), 0.16, 'triangle', 0.11, index * 0.09)),
    lose: () => [0, -3, -7].forEach((note, index) => tone(196 * 2 ** (note / 12), 0.22, 'sawtooth', 0.07, index * 0.14)),
    click: () => tone(520, 0.03, 'square', 0.04),
    toggle: () => { on = !on; store.set('steam-proto:sound', on); return on; },
    isOn: () => on,
  };
})();

export const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
