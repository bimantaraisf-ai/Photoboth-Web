/**
 * LensaBooth Procedural Sound Effects via Web Audio API:
 * 100% offline, zero-latency, zero external audio asset dependencies.
 */

let sharedAudioContext: AudioContext | null = null;

export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    try {
      sharedAudioContext = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

/**
 * Unlocks Web Audio API on first user interaction (touch/click/key).
 * Handles Chrome Android, Safari iOS, and desktop browser autoplay restrictions safely.
 */
export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Closes shared AudioContext on booth teardown to release hardware audio session cleanly.
 */
export function disposeAudioContext(): void {
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    sharedAudioContext.close().catch(() => {});
  }
  sharedAudioContext = null;
}

/**
 * Procedurally synthesizes a crisp mechanical DSLR shutter sound.
 * Recreates the two-stage acoustic profile:
 * 1. Mirror lift & front curtain click (0–20ms)
 * 2. Brief gap (20–45ms)
 * 3. Rear curtain release & mirror slap (45–80ms)
 */
export function playShutterSound(enabled: boolean = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  unlockAudio();

  const now = ctx.currentTime;
  const sampleRate = ctx.sampleRate;

  // 100ms noise buffer
  const length = Math.floor(sampleRate * 0.1);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const white = Math.random() * 2 - 1;
    // Stage 1: Front curtain snap (0 - 20ms)
    const env1 = t < 0.02 ? Math.exp(-t * 220) : 0;
    // Stage 2: Rear curtain & mechanical slap (45 - 80ms)
    const env2 = t >= 0.045 && t < 0.08 ? Math.exp(-(t - 0.045) * 180) : 0;
    data[i] = white * (env1 * 0.85 + env2 * 0.7);
  }

  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = buffer;

  // Bandpass filter for metallic camera body resonant cavity
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1900, now);
  filter.Q.setValueAtTime(2.4, now);

  // Low frequency thud transient for mirror recoil
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(140, now);
  osc.frequency.exponentialRampToValueAtTime(35, now + 0.045);
  oscGain.gain.setValueAtTime(0.45, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
  osc.connect(oscGain);
  oscGain.connect(ctx.destination);

  const mainGain = ctx.createGain();
  mainGain.gain.setValueAtTime(0.9, now);

  noiseSource.connect(filter);
  filter.connect(mainGain);
  mainGain.connect(ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      oscGain.disconnect();
    } catch {
      // Ignore disconnect error
    }
  };

  noiseSource.onended = () => {
    try {
      noiseSource.disconnect();
      filter.disconnect();
      mainGain.disconnect();
    } catch {
      // Ignore disconnect error
    }
  };

  try {
    osc.start(now);
    osc.stop(now + 0.05);
    noiseSource.start(now);
    noiseSource.stop(now + 0.11);
  } catch {
    // Audio failure suppressed gracefully
  }
}

/**
 * Synthesizes a soft, pleasant countdown beep.
 * @param isFinal If true, emits a distinct high-pitched chirp on the final capture second.
 * @param enabled Whether sound effects are enabled.
 */
export function playCountdownBeep(isFinal: boolean = false, enabled: boolean = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  unlockAudio();

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  // Regular countdown beep: 880 Hz (A5), final chirp: 1320 Hz (E6)
  const freq = isFinal ? 1320 : 880;
  const duration = isFinal ? 0.12 : 0.08;

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.28, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Ignore disconnect error
    }
  };

  try {
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch {
    // Audio failure suppressed gracefully
  }
}
