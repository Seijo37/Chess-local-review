// Sintetitzador de sons estil tauler de fusta (Chess.com) amb Web Audio API
// 100% local, sense fitxers d'àudio externs ni peticions de xarxa.

let audioCtx = null;
let muted = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, {
  freqStart = 180,
  freqEnd = 90,
  duration = 0.055,
  type = 'triangle',
  gainPeak = 0.16,
  delay = 0
} = {}) {
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
  if (freqEnd && freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.01);
}

function playWoodClick(ctx, { delay = 0, pitch = 1, gain = 0.18, filterFreq = 950 } = {}) {
  const now = ctx.currentTime + delay;

  // Cos de fusta greu i sec
  playTone(ctx, {
    freqStart: 165 * pitch,
    freqEnd: 72 * pitch,
    duration: 0.048,
    type: 'triangle',
    gainPeak: gain,
    delay
  });

  // Transitori breu de xoc sobre el tauler
  const bufferSize = Math.floor(ctx.sampleRate * 0.022);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq * pitch, now);
  filter.Q.setValueAtTime(1.8, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(gain * 0.55, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);

  noise.start(now);
  noise.stop(now + 0.025);
}

export function setMuted(value) {
  muted = Boolean(value);
}

export function isMuted() {
  return muted;
}

/**
 * Reprodueix un so discret d'escacs.
 * @param {'move'|'capture'|'check'|'castle'|'promote'|'gameEnd'|'correct'|'wrong'} kind
 */
export function playSound(kind) {
  if (muted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (kind) {
      case 'move':
        playWoodClick(ctx, { pitch: 1, gain: 0.17, filterFreq: 880 });
        break;

      case 'capture':
        playWoodClick(ctx, { pitch: 1.18, gain: 0.22, filterFreq: 1380 });
        playTone(ctx, {
          freqStart: 240,
          freqEnd: 82,
          duration: 0.06,
          type: 'sine',
          gainPeak: 0.14
        });
        break;

      case 'castle':
        playWoodClick(ctx, { delay: 0, pitch: 0.96, gain: 0.16, filterFreq: 840 });
        playWoodClick(ctx, { delay: 0.085, pitch: 1.08, gain: 0.17, filterFreq: 960 });
        break;

      case 'check':
        playWoodClick(ctx, { pitch: 1.05, gain: 0.16, filterFreq: 1050 });
        playTone(ctx, {
          freqStart: 587.33,
          freqEnd: 587.33,
          duration: 0.09,
          type: 'triangle',
          gainPeak: 0.09,
          delay: 0.015
        });
        playTone(ctx, {
          freqStart: 880,
          freqEnd: 880,
          duration: 0.12,
          type: 'sine',
          gainPeak: 0.075,
          delay: 0.055
        });
        break;

      case 'promote':
        playWoodClick(ctx, { pitch: 1.05, gain: 0.14, filterFreq: 1000 });
        playTone(ctx, { freqStart: 523.25, freqEnd: 523.25, duration: 0.08, type: 'sine', gainPeak: 0.08, delay: 0.01 });
        playTone(ctx, { freqStart: 659.25, freqEnd: 659.25, duration: 0.09, type: 'sine', gainPeak: 0.085, delay: 0.055 });
        playTone(ctx, { freqStart: 783.99, freqEnd: 783.99, duration: 0.14, type: 'sine', gainPeak: 0.09, delay: 0.105 });
        break;

      case 'gameEnd':
        playWoodClick(ctx, { pitch: 0.9, gain: 0.15, filterFreq: 760 });
        playTone(ctx, { freqStart: 392.0, freqEnd: 392.0, duration: 0.14, type: 'triangle', gainPeak: 0.07, delay: 0.04 });
        playTone(ctx, { freqStart: 523.25, freqEnd: 523.25, duration: 0.22, type: 'sine', gainPeak: 0.08, delay: 0.12 });
        break;

      case 'correct':
        playTone(ctx, { freqStart: 523.25, freqEnd: 523.25, duration: 0.085, type: 'sine', gainPeak: 0.1, delay: 0 });
        playTone(ctx, { freqStart: 659.25, freqEnd: 659.25, duration: 0.15, type: 'sine', gainPeak: 0.11, delay: 0.065 });
        break;

      case 'wrong':
        playTone(ctx, { freqStart: 220, freqEnd: 175, duration: 0.09, type: 'triangle', gainPeak: 0.1, delay: 0 });
        playTone(ctx, { freqStart: 175, freqEnd: 138, duration: 0.14, type: 'triangle', gainPeak: 0.095, delay: 0.07 });
        break;

      default:
        playWoodClick(ctx);
        break;
    }
  } catch {
    // Ignorar silenciosament bloquejos d'autoplay o absència d'àudio
  }
}
