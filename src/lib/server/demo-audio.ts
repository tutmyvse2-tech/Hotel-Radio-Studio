/**
 * Демо-движок: синтезирует короткий мягкий «лаунж»-фрагмент (пэды + пульс + бас),
 * чтобы весь цикл «партия → прослушивание → оценка → библиотека» работал без fmusic.
 */
import { MODES, ROOTS, type ModeId } from "@/lib/catalog";
import { mulberry32 } from "@/lib/promptgen";

const SR = 22050;

const SCALES: Record<ModeId, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const ROOT_SEMITONE: Record<string, number> = {
  C: 0, "C#": 1, D: 2, Eb: 3, E: 4, F: 5, "F#": 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11,
};

const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface DemoParams {
  seed: number;
  bpm: number;
  keyName: string;
  hasKick: boolean;
  hasPercussion: boolean;
  style: string;
}

export function synthDemoWav(p: DemoParams): { buffer: Buffer; durationSec: number } {
  const rng = mulberry32(p.seed);
  const [rootName, modeName] = p.keyName.split(" ");
  const root = ROOT_SEMITONE[rootName] ?? ROOT_SEMITONE[ROOTS[0]] ?? 0;
  const mode = (MODES.includes(modeName as ModeId) ? modeName : "minor") as ModeId;
  const scale = SCALES[mode];

  const beat = 60 / Math.max(50, Math.min(130, p.bpm));
  const bar = beat * 4;
  const bars = 10;
  const dur = Math.min(42, Math.max(22, bar * bars));
  const total = Math.floor(dur * SR);
  const buf = new Float32Array(total);

  const degrees = mode === "major" || mode === "lydian" || mode === "mixolydian" ? [0, 5, 3, 4] : [0, 5, 2, 6];
  const baseMidi = 48 + root;

  const scaleNote = (deg: number, oct = 0) => {
    const d = ((deg % 7) + 7) % 7;
    const extra = Math.floor(deg / 7);
    return baseMidi + scale[d] + 12 * (extra + oct);
  };

  const chordBars = 2;
  const nChords = Math.ceil(bars / chordBars);
  for (let c = 0; c < nChords; c++) {
    const deg = degrees[c % degrees.length];
    const start = c * chordBars * bar;
    const len = chordBars * bar;
    const notes = [0, 2, 4, 6].map((k) => scaleNote(deg + k, 0));
    // Пэд
    for (const n of notes) {
      const f = midiToHz(n + 12);
      const s0 = Math.floor(start * SR);
      const s1 = Math.min(total, Math.floor((start + len + 0.8) * SR));
      const ph = rng() * Math.PI * 2;
      for (let i = s0; i < s1; i++) {
        const t = (i - s0) / SR;
        const attack = Math.min(1, t / 0.9);
        const release = Math.min(1, (len + 0.8 - t) / 0.8);
        const env = Math.max(0, Math.min(attack, release));
        const w = Math.sin(2 * Math.PI * f * t + ph) + 0.35 * Math.sin(2 * Math.PI * f * 2 * t + ph) + 0.12 * Math.sin(2 * Math.PI * f * 3 * t);
        buf[i] += 0.05 * env * w;
      }
    }
    // Бас (выше 50 Гц, мягкий)
    const bf = midiToHz(scaleNote(deg, -1) + 12);
    for (let b = 0; b < chordBars * 2; b++) {
      const t0 = start + b * 2 * beat;
      const s0 = Math.floor(t0 * SR);
      const l = Math.floor(1.6 * beat * SR);
      for (let i = 0; i < l && s0 + i < total; i++) {
        const t = i / SR;
        const env = Math.min(1, t / 0.02) * Math.exp(-t * 1.8);
        buf[s0 + i] += 0.16 * env * Math.sin(2 * Math.PI * bf * t);
      }
    }
  }

  // Ведущий тембр: мягкие щипки по аккордовым тонам
  const step = beat / 2;
  const steps = Math.floor(dur / step);
  for (let s = 0; s < steps; s++) {
    if (rng() < 0.45) continue;
    const t0 = s * step;
    const c = Math.floor(t0 / (chordBars * bar)) % degrees.length;
    const deg = degrees[c] + [0, 2, 4, 6, 7][Math.floor(rng() * 5)];
    const f = midiToHz(scaleNote(deg, 1) + 12);
    const s0 = Math.floor(t0 * SR);
    const l = Math.floor(1.4 * SR);
    for (let i = 0; i < l && s0 + i < total; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.006) * Math.exp(-t * 3.2);
      buf[s0 + i] += 0.07 * env * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t));
    }
  }

  // Ударные: тихий кик + шейкер
  if (p.hasKick) {
    for (let b = 0; b * beat < dur; b++) {
      if (b % 2 !== 0 && p.style !== "chillout") continue;
      const s0 = Math.floor(b * beat * SR);
      const l = Math.floor(0.22 * SR);
      let phase = 0;
      for (let i = 0; i < l && s0 + i < total; i++) {
        const t = i / SR;
        const f = 52 + 60 * Math.exp(-t * 24);
        phase += (2 * Math.PI * f) / SR;
        buf[s0 + i] += 0.12 * Math.exp(-t * 14) * Math.sin(phase);
      }
    }
  }
  if (p.hasPercussion) {
    let prev = 0;
    for (let s = 0; s < steps; s++) {
      const t0 = s * step + (s % 2 ? step * 0.08 : 0);
      const s0 = Math.floor(t0 * SR);
      const l = Math.floor(0.05 * SR);
      for (let i = 0; i < l && s0 + i < total; i++) {
        const n = rng() * 2 - 1;
        const hp = n - prev;
        prev = n;
        buf[s0 + i] += 0.018 * Math.exp((-i / SR) * 70) * hp * (s % 2 ? 0.7 : 1);
      }
    }
  }

  // Простая реверберация (гребёнки)
  const combs = [
    [Math.floor(0.043 * SR), 0.38],
    [Math.floor(0.067 * SR), 0.32],
    [Math.floor(0.101 * SR), 0.28],
  ] as const;
  const wet = new Float32Array(total);
  for (const [d, g] of combs) {
    for (let i = d; i < total; i++) wet[i] += g * (buf[i - d] + wet[i - d] * 0.55);
  }
  let peak = 0;
  for (let i = 0; i < total; i++) {
    buf[i] += 0.55 * wet[i];
    const fade = Math.min(1, i / (0.6 * SR), (total - i) / (2.2 * SR));
    buf[i] *= fade;
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  const gain = peak > 0 ? 0.55 / peak : 1;

  const pcm = Buffer.alloc(44 + total * 2);
  pcm.write("RIFF", 0, "ascii");
  pcm.writeUInt32LE(36 + total * 2, 4);
  pcm.write("WAVE", 8, "ascii");
  pcm.write("fmt ", 12, "ascii");
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(SR, 24);
  pcm.writeUInt32LE(SR * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36, "ascii");
  pcm.writeUInt32LE(total * 2, 40);
  for (let i = 0; i < total; i++) {
    const v = Math.max(-1, Math.min(1, buf[i] * gain));
    pcm.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return { buffer: pcm, durationSec: total / SR };
}
