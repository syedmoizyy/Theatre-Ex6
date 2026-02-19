const SOUND_PATHS = {
  dayLoop: "/sounds/day_loop.mp3",
  nightLoop: "/sounds/night_loop.mp3",
  impact: "/sounds/impact_hit.mp3",
  summon: "/sounds/magic_swirl.mp3"
};

const state = {
  context: null,
  masterGain: null,
  dayGain: null,
  nightGain: null,
  daySource: null,
  nightSource: null,
  buffers: {},
  ready: false,
  muted: false,
  masterVolume: 0.75,
  mode: "DAY"
};

export async function initAudio({ initialMode = "DAY" } = {}) {
  if (state.ready) return getAudioState();

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    console.warn("[Audio] Web Audio API not supported in this browser.");
    return getAudioState();
  }

  state.context = new AudioCtx();
  if (state.context.state !== "running") {
    await state.context.resume();
  }

  state.masterGain = state.context.createGain();
  state.dayGain = state.context.createGain();
  state.nightGain = state.context.createGain();
  state.masterGain.connect(state.context.destination);
  state.dayGain.connect(state.masterGain);
  state.nightGain.connect(state.masterGain);

  state.buffers.dayLoop = await loadBufferSafe(state.context, SOUND_PATHS.dayLoop);
  state.buffers.nightLoop = await loadBufferSafe(state.context, SOUND_PATHS.nightLoop);
  state.buffers.impact = await loadBufferSafe(state.context, SOUND_PATHS.impact);
  state.buffers.summon = await loadBufferSafe(state.context, SOUND_PATHS.summon);

  if (state.buffers.dayLoop) {
    state.daySource = createLoopSource(state.context, state.buffers.dayLoop, state.dayGain);
    state.daySource.start();
  }
  if (state.buffers.nightLoop) {
    state.nightSource = createLoopSource(state.context, state.buffers.nightLoop, state.nightGain);
    state.nightSource.start();
  }

  setMasterVolume(state.masterVolume);
  state.ready = true;
  setMode(initialMode, { duration: 0.01 });

  return getAudioState();
}

export function setMode(mode, { duration = 0.8 } = {}) {
  if (!state.ready) return;
  const normalized = mode === "NIGHT" ? "NIGHT" : "DAY";
  state.mode = normalized;

  const now = state.context.currentTime;
  const dayTarget = normalized === "DAY" ? 1 : 0;
  const nightTarget = normalized === "NIGHT" ? 1 : 0;

  state.dayGain.gain.cancelScheduledValues(now);
  state.nightGain.gain.cancelScheduledValues(now);
  state.dayGain.gain.setValueAtTime(state.dayGain.gain.value, now);
  state.nightGain.gain.setValueAtTime(state.nightGain.gain.value, now);
  state.dayGain.gain.linearRampToValueAtTime(dayTarget, now + duration);
  state.nightGain.gain.linearRampToValueAtTime(nightTarget, now + duration);
}

export function playImpact() {
  playOneShotBuffer("impact", 1.0);
}

export function playSummon() {
  playOneShotBuffer("summon", 0.85);
}

export function setMasterVolume(volume) {
  state.masterVolume = Math.min(1, Math.max(0, volume ?? 0));
  if (!state.masterGain || !state.context) return;

  const now = state.context.currentTime;
  const target = state.muted ? 0 : state.masterVolume;
  state.masterGain.gain.cancelScheduledValues(now);
  state.masterGain.gain.linearRampToValueAtTime(target, now + 0.08);
}

export function toggleMute() {
  state.muted = !state.muted;
  setMasterVolume(state.masterVolume);
  return state.muted;
}

export function getAudioState() {
  const loaded = state.ready
    ? [state.buffers.dayLoop, state.buffers.nightLoop, state.buffers.impact, state.buffers.summon].filter(Boolean).length
    : 0;
  return {
    ready: state.ready,
    muted: state.muted,
    volume: state.masterVolume,
    mode: state.mode,
    contextState: state.context?.state ?? "uninitialized",
    loadedSounds: loaded,
    totalSounds: 4
  };
}

async function loadBufferSafe(context, path) {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      console.warn(`[Audio] ${path} -> HTTP ${response.status}`);
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    return await context.decodeAudioData(arrayBuffer);
  } catch (err) {
    console.warn(`[Audio] Could not load/decode ${path}:`, err.message ?? err);
    return null;
  }
}

function createLoopSource(context, audioBuffer, targetGainNode) {
  const src = context.createBufferSource();
  src.buffer = audioBuffer;
  src.loop = true;
  src.connect(targetGainNode);
  return src;
}

function playOneShotBuffer(name, gainValue) {
  if (!state.ready || !state.context || !state.buffers[name]) return;

  const source = state.context.createBufferSource();
  const gain = state.context.createGain();
  gain.gain.value = gainValue;

  source.buffer = state.buffers[name];
  source.connect(gain);
  gain.connect(state.masterGain);
  source.start();
}
