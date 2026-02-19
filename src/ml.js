import * as tmImage from "@teachablemachine/image";

const CONFIG = {
  threshold: 0.88,
  streakFrames: 12,
  perGestureCooldownMs: 1200,
  intensityEmaAlpha: 0.18
};

const IDLE_CLASS = "IDLE";

function normalizeLabel(rawLabel) {
  if (!rawLabel) return IDLE_CLASS;
  const s = rawLabel.trim();
  if (s.startsWith("CLASS_A")) return "CLASS_A";
  if (s.startsWith("CLASS_B")) return "CLASS_B";
  if (s.startsWith("CLASS_C")) return "CLASS_C";
  if (s.startsWith("CLASS_D")) return "CLASS_D";
  return IDLE_CLASS;
}

const state = {
  model: null,
  webcam: null,
  previewCanvas: null,
  previewCtx: null,
  labelContainer: null,
  lastUpdateTs: 0,
  classStreakLabel: "",
  classStreakCount: 0,
  gestureCooldownUntil: new Map(),
  topClass: "None",
  topProb: 0,
  committedGesture: "None",
  smoothedIntensity: 0.5,
  ready: false,
  error: null,
  onGestureCommitted: () => {},
  onIntensity: () => {}
};

export async function initML({
  modelURL,
  onGestureCommitted,
  onIntensity,
  previewCanvasId = "ml-preview"
}) {
  if (!modelURL || modelURL.includes("PASTE_TEACHABLE_MACHINE") || !modelURL.endsWith("/")) {
    throw new Error(
      "MODEL_URL must be a Teachable Machine share URL ending with '/'. " +
      "Set VITE_MODEL_URL in .env or edit the default in src/main.js."
    );
  }

  state.onGestureCommitted = typeof onGestureCommitted === "function" ? onGestureCommitted : () => {};
  state.onIntensity = typeof onIntensity === "function" ? onIntensity : () => {};
  state.previewCanvas = document.getElementById(previewCanvasId);
  state.previewCtx = state.previewCanvas?.getContext("2d") ?? null;

  try {
    state.model = await tmImage.load(`${modelURL}model.json`, `${modelURL}metadata.json`);
    state.webcam = new tmImage.Webcam(320, 240, true);
    await state.webcam.setup();
    await state.webcam.play();

    if (state.previewCanvas) {
      state.previewCanvas.width = state.webcam.canvas.width;
      state.previewCanvas.height = state.webcam.canvas.height;
    }

    state.ready = true;
    state.error = null;
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
    state.ready = false;
    throw new Error(`Failed to initialize ML: ${state.error}`);
  }

  return getMLState();
}

export async function updateML() {
  if (!state.ready || !state.model || !state.webcam) return getMLState();

  state.webcam.update();
  const predictions = await state.model.predict(state.webcam.canvas);
  const sorted = [...predictions].sort((a, b) => b.probability - a.probability);
  const top = sorted[0] ?? { className: "None", probability: 0 };
  const normalized = normalizeLabel(top.className);

  state.topClass = normalized;
  state.topProb = top.probability;

  updateStability(normalized, top.probability);
  updateIntensityFromProb(top.probability);
  drawPreview();

  return getMLState();
}

export function getMLState() {
  return {
    ready: state.ready,
    error: state.error,
    topClass: state.topClass,
    topProb: state.topProb,
    committedGesture: state.committedGesture,
    intensity: state.smoothedIntensity
  };
}

function updateStability(className, probability) {
  const now = performance.now();
  if (probability > CONFIG.threshold) {
    if (className === state.classStreakLabel) {
      state.classStreakCount += 1;
    } else {
      state.classStreakLabel = className;
      state.classStreakCount = 1;
    }
  } else {
    state.classStreakLabel = "";
    state.classStreakCount = 0;
  }

  if (!state.classStreakLabel || state.classStreakCount < CONFIG.streakFrames) {
    return;
  }

  if (className === IDLE_CLASS) {
    state.classStreakCount = 0;
    state.classStreakLabel = "";
    return;
  }

  const cooldownUntil = state.gestureCooldownUntil.get(className) ?? 0;
  if (now < cooldownUntil) return;

  state.gestureCooldownUntil.set(className, now + CONFIG.perGestureCooldownMs);
  state.classStreakCount = 0;
  state.classStreakLabel = "";
  state.committedGesture = className;
  state.onGestureCommitted(className);
}

function updateIntensityFromProb(topProb) {
  const rawIntensity = Math.min(1, Math.max(0, (topProb - 0.4) / 0.55));
  state.smoothedIntensity =
    state.smoothedIntensity * (1 - CONFIG.intensityEmaAlpha) + rawIntensity * CONFIG.intensityEmaAlpha;
  state.onIntensity(state.smoothedIntensity);
}

function drawPreview() {
  if (!state.previewCtx || !state.previewCanvas || !state.webcam) return;
  state.previewCtx.clearRect(0, 0, state.previewCanvas.width, state.previewCanvas.height);
  state.previewCtx.drawImage(state.webcam.canvas, 0, 0);
}
