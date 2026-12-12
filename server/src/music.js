/* A small music box, made in code, so no recording needs a licence.
   The tune is the chorus of "Jingle Bells" (James Lord Pierpont, 1857), which is in the public domain. */

const RATE = 44100;
const N = { C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880, B5: 987.77, C6: 1046.5, G4: 392, C4: 261.63, F4: 349.23, D4: 293.66, E4: 329.63 };
/* [note, beats] */
const TUNE = [
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5], ['E5', 1], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2], ['G5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['E5', 1], ['E5', 2], ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1.5], ['F5', 0.5], ['F5', 1], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5], ['G5', 1], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4],
];
/* one bass note per bar of four beats */
const BASS = ['C4', 'C4', 'C4', 'C4', 'F4', 'C4', 'D4', 'G4', 'C4', 'C4', 'C4', 'C4', 'F4', 'C4', 'G4', 'C4'];

function bell(buf, start, freq, amp, decay) {
  const parts = [[1, 1, 1], [2, 0.32, 1.8], [3.01, 0.14, 3], [4.2, 0.08, 4.5], [5.4, 0.04, 6]];
  const len = Math.min(buf.length - start, Math.floor(RATE * 2.4));
  for (let i = 0; i < len; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    let v = 0;
    for (const [m, a, dk] of parts) v += Math.sin(2 * Math.PI * freq * m * t) * a * Math.exp(-t * decay * dk);
    buf[start + i] += v * amp * attack;
  }
}

/* Returns a WAV file (Buffer) of the given length in seconds. */
export function musicWav(seconds, { bpm = 104 } = {}) {
  const total = Math.ceil(seconds * RATE);
  const dry = new Float32Array(total);
  const beat = 60 / bpm;
  const lead = 0.6;
  let t = lead;
  while (t < seconds) {
    for (const [note, beats] of TUNE) {
      if (t >= seconds) break;
      bell(dry, Math.floor(t * RATE), N[note], 0.22, 2.2);
      t += beats * beat;
    }
    t += 2 * beat;
  }
  for (let bar = 0; lead + bar * 4 * beat < seconds; bar++) {
    const f = N[BASS[bar % BASS.length]];
    bell(dry, Math.floor((lead + bar * 4 * beat) * RATE), f / 2, 0.1, 1.2);
    bell(dry, Math.floor((lead + (bar * 4 + 2) * beat) * RATE), f, 0.05, 1.6);
  }
  /* a little room: a few fading echoes */
  const out = new Float32Array(total);
  const taps = [[0, 1], [0.043, 0.32], [0.087, 0.22], [0.131, 0.15], [0.193, 0.1], [0.271, 0.07]];
  for (const [d, g] of taps) { const o = Math.floor(d * RATE); for (let i = o; i < total; i++) out[i] += dry[i - o] * g; }
  const fade = Math.floor(0.9 * RATE);
  for (let i = 0; i < total; i++) {
    let v = out[i];
    if (i > total - fade) v *= (total - i) / fade;
    out[i] = Math.max(-1, Math.min(1, Math.tanh(v * 1.2)));
  }
  const wav = Buffer.alloc(44 + total * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + total * 2, 4); wav.write('WAVE', 8); wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) wav.writeInt16LE(Math.round(out[i] * 32000), 44 + i * 2);
  return wav;
}
