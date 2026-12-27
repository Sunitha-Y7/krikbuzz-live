/**
 * Broadcast sound effects & voice announcement system for Krikbuzz Live.
 * - Plays three distinct balanced stadium MP3 clips (FOUR, SIX, WICKET).
 * - Layers energetic original English sports-announcer voice cues via the
 *   browser Speech Synthesis API synchronized over each stadium effect.
 * - Deduplicates by `${matchId}:${seq}`, cancels prior audio/speech so sounds
 *   never overlap, gates autoplay until user interaction, respects mute & hidden
 *   tabs, and never fires during initial load, scrolling, or reconnect replay.
 */

export type MatchSoundTone = 'four' | 'six' | 'wicket' | 'milestone';

const STORAGE_KEY = 'krikbuzz-sound-enabled';
const FOUR_APPLAUSE_SRC = '/sfx/four-applause.mp3';
const SIX_APPLAUSE_SRC = '/sfx/six-applause.mp3';
const WICKET_APPLAUSE_SRC = '/sfx/wicket-applause.mp3';

// four-applause.mp3 peaks lower (-31 dB mean vs -20 dB on six/wicket), so boost cleanly.
const FOUR_VOLUME = 0.98;
const SIX_VOLUME = 0.78;
const WICKET_VOLUME = 0.72;

type StadiumSfxTone = 'four' | 'six' | 'wicket';

const VOICE_CUES: Record<StadiumSfxTone, { text: string; rate: number; pitch: number; volume: number; delayMs: number }> = {
  four: { text: 'FOUR!', rate: 1.12, pitch: 1.08, volume: 0.92, delayMs: 80 },
  six: { text: 'SIX!', rate: 1.04, pitch: 1.24, volume: 1.0, delayMs: 90 },
  wicket: { text: 'WICKET!', rate: 0.92, pitch: 0.86, volume: 0.96, delayMs: 120 },
};

let sharedCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
const stadiumAudioEls: Record<StadiumSfxTone, HTMLAudioElement | null> = {
  four: null,
  six: null,
  wicket: null,
};
let audioUnlocked = false;
let voiceTimerId: number | null = null;
const playedEventKeys = new Set<string>();
const MAX_PLAYED_KEYS = 600;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

function getStadiumAudioConfig(tone: StadiumSfxTone): { src: string; volume: number } {
  if (tone === 'six') return { src: SIX_APPLAUSE_SRC, volume: SIX_VOLUME };
  if (tone === 'wicket') return { src: WICKET_APPLAUSE_SRC, volume: WICKET_VOLUME };
  return { src: FOUR_APPLAUSE_SRC, volume: FOUR_VOLUME };
}

function getStadiumAudioElements(): Record<StadiumSfxTone, HTMLAudioElement | null> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return { four: null, six: null, wicket: null };
  }
  try {
    (['four', 'six', 'wicket'] as const).forEach((tone) => {
      if (!stadiumAudioEls[tone]) {
        const cfg = getStadiumAudioConfig(tone);
        const el = new Audio(cfg.src);
        el.preload = 'auto';
        el.volume = cfg.volume;
        stadiumAudioEls[tone] = el;
      }
    });
  } catch {
    return { four: null, six: null, wicket: null };
  }
  return stadiumAudioEls;
}

function recordPlayedKey(key: string): boolean {
  if (playedEventKeys.has(key)) return false;
  playedEventKeys.add(key);
  if (playedEventKeys.size > MAX_PLAYED_KEYS) {
    const oldest = playedEventKeys.values().next().value;
    if (oldest !== undefined) playedEventKeys.delete(oldest);
  }
  return true;
}

function pickEnglishBroadcastVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const preferredPatterns = [
    /en[-_](GB|AU|IN|US)/i,
    /^en/i,
  ];
  for (const pat of preferredPatterns) {
    const match = voices.find((v) => pat.test(v.lang) && !/whisper|zarvox|trinoids/i.test(v.name));
    if (match) return match;
  }
  return null;
}

function cancelVoiceCue(): void {
  if (voiceTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(voiceTimerId);
    voiceTimerId = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}

function speakEventCue(tone: StadiumSfxTone): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (!audioUnlocked) return;
  if (typeof document !== 'undefined' && document.hidden) return;

  const cue = VOICE_CUES[tone];
  cancelVoiceCue();

  voiceTimerId = window.setTimeout(() => {
    voiceTimerId = null;
    try {
      if (typeof document !== 'undefined' && document.hidden) return;
      const utter = new SpeechSynthesisUtterance(cue.text);
      const voice = pickEnglishBroadcastVoice();
      if (voice) utter.voice = voice;
      utter.lang = voice?.lang || 'en-GB';
      utter.rate = cue.rate;
      utter.pitch = cue.pitch;
      utter.volume = cue.volume;
      window.speechSynthesis.speak(utter);
    } catch {
      // Gracefully fall back to stadium crowd audio alone
    }
  }, cue.delayMs);
}

/**
 * Immediately stop and rewind any playing stadium audio and cancel active voice calls.
 */
export function stopStadiumApplause(): void {
  cancelVoiceCue();
  for (const el of [stadiumAudioEls.four, stadiumAudioEls.six, stadiumAudioEls.wicket]) {
    if (!el) continue;
    try {
      el.pause();
      el.currentTime = 0;
    } catch {
      // Ignore media element reset errors
    }
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

export function loadSoundPreference(): boolean {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export function saveSoundPreference(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Unlock Web Audio, preload stadium MP3 clips, and warm Speech Synthesis voices
 * on direct user gesture. Never autoplays audio before user interaction.
 */
export function unlockMatchAudio(): void {
  audioUnlocked = true;
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore if still blocked by browser policy
    });
  }
  const els = getStadiumAudioElements();
  for (const el of [els.four, els.six, els.wicket]) {
    if (el && el.readyState === 0) {
      try {
        el.load();
      } catch {
        // Ignore preload errors
      }
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.getVoices();
    } catch {
      // Ignore voice enumeration errors
    }
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'triangle',
  endFreq?: number
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playWoodImpact(
  ctx: AudioContext,
  startOffset: number,
  centerFreq: number,
  q: number,
  duration: number,
  gainPeak: number
): void {
  const now = ctx.currentTime + startOffset;
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(centerFreq, now);
  filter.Q.setValueAtTime(q, now);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  source.start(now);
  source.stop(now + duration + 0.01);
}

function playStadiumEventMp3(tone: StadiumSfxTone): boolean {
  if (!audioUnlocked) return false;
  const els = getStadiumAudioElements();
  const target = els[tone];
  if (!target) return false;

  const cfg = getStadiumAudioConfig(tone);
  stopStadiumApplause();
  target.volume = cfg.volume;
  target.currentTime = 0;

  try {
    const p = target.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Silently swallow browser autoplay rejection until next user gesture
      });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Play synchronized stadium crowd audio + short announcer voice cue for a
 * genuinely new LIVE cricket event:
 * - FOUR:   /sfx/four-applause.mp3 + "FOUR!"
 * - SIX:    /sfx/six-applause.mp3  + "SIX!"
 * - WICKET: /sfx/wicket-applause.mp3 + "WICKET!"
 */
export function playMatchSound(
  tone: MatchSoundTone,
  enabled: boolean,
  eventKey?: string
): void {
  if (!enabled) return;
  if (!audioUnlocked) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (eventKey && !recordPlayedKey(eventKey)) return;

  if (tone === 'four' || tone === 'six' || tone === 'wicket') {
    const playedMp3 = playStadiumEventMp3(tone);
    speakEventCue(tone);
    if (playedMp3) return;
  } else {
    stopStadiumApplause();
  }

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  try {
    if (tone === 'four') {
      playWoodImpact(ctx, 0, 1450, 3.2, 0.045, 0.055);
      playTone(ctx, 659.25, 0.03, 0.16, 0.055, 'triangle');
      playTone(ctx, 783.99, 0.11, 0.22, 0.06, 'sine');
    } else if (tone === 'six') {
      playWoodImpact(ctx, 0, 1750, 2.6, 0.055, 0.07);
      playTone(ctx, 523.25, 0.03, 0.15, 0.05, 'triangle');
      playTone(ctx, 659.25, 0.095, 0.16, 0.055, 'triangle');
      playTone(ctx, 783.99, 0.16, 0.2, 0.06, 'sine');
      playTone(ctx, 1046.5, 0.22, 0.34, 0.05, 'sine');
    } else if (tone === 'wicket') {
      playWoodImpact(ctx, 0, 980, 4.0, 0.065, 0.085);
      playWoodImpact(ctx, 0.042, 1620, 4.5, 0.045, 0.06);
      playTone(ctx, 392.0, 0.03, 0.19, 0.065, 'triangle', 370);
      playTone(ctx, 293.66, 0.17, 0.34, 0.07, 'sine', 268);
    } else if (tone === 'milestone') {
      playTone(ctx, 698.46, 0.0, 0.22, 0.048, 'sine');
      playTone(ctx, 880.0, 0.09, 0.26, 0.052, 'triangle');
      playTone(ctx, 1046.5, 0.19, 0.42, 0.055, 'sine');
    }
  } catch {
    // Ignore transient audio scheduling errors
  }
}

/**
 * Tiny confirmation chime played when the user enables stadium sound.
 */
export function playUnmuteConfirm(): void {
  unlockMatchAudio();
  const ctx = getAudioContext();
  if (!ctx) return;
  const run = () => {
    try {
      playTone(ctx, 587.33, 0, 0.11, 0.04, 'sine');
      playTone(ctx, 880.0, 0.07, 0.15, 0.04, 'sine');
    } catch {
      // Ignore
    }
  };
  if (ctx.state === 'suspended') {
    void ctx.resume().then(run).catch(() => {});
  } else {
    run();
  }
}
