/**
 * Run: npm install && npm run dev
 * Config: set VITE_MODEL_URL in .env (or edit MODEL_URL below)
 * World: WORLD_URL points to the GLB in /public
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  getEffectsState,
  initEffects,
  transitionTo,
  updateEffects
} from "./effects.js";
import {
  getCameraRigState,
  initCameraRig,
  setMode as setCameraMode,
  triggerImpact,
  update as updateCameraRig
} from "./cameraRig.js";
import {
  getParticleState,
  initParticles,
  setFirefliesEnabled,
  setSummonEnabled,
  toggleSummon,
  update as updateParticles
} from "./particles.js";
import { getMLState, initML, updateML } from "./ml.js";
import {
  getAudioState,
  initAudio,
  playImpact,
  playSummon,
  setMasterVolume,
  setMode as setAudioMode,
  toggleMute
} from "./audio.js";
import { loadWorld } from "./world.js";

const MODEL_URL = import.meta.env.VITE_MODEL_URL || "https://teachablemachine.withgoogle.com/models/QFb42pQHW/";
const WORLD_URL = "/Enchanted Forest River Clearing_texture_mesh.glb";
const ENABLE_AUDIO = false;
const GESTURE_CLASS_A = "CLASS_A"; // DAY + ORBIT
const GESTURE_CLASS_B = "CLASS_B"; // NIGHT + GLIDE
const GESTURE_CLASS_C = "CLASS_C"; // IMPACT
const GESTURE_CLASS_D = "CLASS_D"; // SUMMON TOGGLE

const appEl = document.getElementById("scene-root");
const overlayEl = document.getElementById("start-overlay");
const startButtonEl = document.getElementById("start-button");

const hudWorldEl = document.getElementById("hud-world");
const hudModeEl = document.getElementById("hud-mode");
const hudFogEl = document.getElementById("hud-fog");
const hudExposureEl = document.getElementById("hud-exposure");
const hudCameraModeEl = document.getElementById("hud-camera-mode");
const hudGestureEl = document.getElementById("hud-gesture");
const hudGestureProbEl = document.getElementById("hud-gesture-prob");
const hudIntensityEl = document.getElementById("hud-intensity");
const hudImpactCooldownEl = document.getElementById("hud-impact-cooldown");
const hudFirefliesEl = document.getElementById("hud-fireflies");
const hudSummonEl = document.getElementById("hud-summon");
const hudParticleCountEl = document.getElementById("hud-particle-count");
const hudFxModeEl = document.getElementById("hud-fx-mode");
const hudAudioStateEl = document.getElementById("hud-audio-state");
const hudVolumeEl = document.getElementById("hud-volume");
const hudStatusEl = document.getElementById("hud-status");
const hudFpsEl = document.getElementById("hud-fps");

const dayButtonEl = document.getElementById("btn-day");
const nightButtonEl = document.getElementById("btn-night");
const cameraOrbitButtonEl = document.getElementById("btn-cam-orbit");
const cameraGlideButtonEl = document.getElementById("btn-cam-glide");
const cameraDollyButtonEl = document.getElementById("btn-cam-dolly");
const cameraImpactButtonEl = document.getElementById("btn-impact");
const firefliesButtonEl = document.getElementById("btn-fireflies");
const summonButtonEl = document.getElementById("btn-summon");
const muteButtonEl = document.getElementById("btn-mute");
const volumeSliderEl = document.getElementById("volume-slider");

const state = {
  started: false,
  worldLoaded: false,
  worldRoot: null,
  worldError: null,
  animationActive: false,
  mode: "DAY",
  cameraMode: "ORBIT",
  intensity: 0.5,
  firefliesOn: true,
  summonOn: false,
  mlGesture: "None",
  mlProb: 0,
  mlReady: false,
  audioReady: false,
  muted: false,
  volume: 0.75,
  framedPosition: null,
  framedTarget: null,
  noclip: true
};

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
appEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#1f2b42");
scene.fog = new THREE.FogExp2("#21324d", 0.045);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
camera.position.set(8, 5, 10);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.target.set(0, 1.5, 0);
controls.enabled = false; // Dev fallback only.

const lights = createLightsRig(scene);
addSubtleGround(scene);
initCameraRig({ camera, renderer, target: new THREE.Vector3(0, 1.5, 0) });
initEffects({ scene, renderer, lights, worldRoot: null });
initParticles({ scene, target: new THREE.Vector3(0, 1.5, 0) });

setMasterVolume(state.volume);
updateHud({
  world: "Waiting to start",
  status: "Idle",
  fps: "--"
});

startButtonEl.addEventListener("click", async () => {
  if (state.started) return;
  state.started = true;
  startButtonEl.disabled = true;
  updateHud({ status: ENABLE_AUDIO ? "Initializing webcam + audio..." : "Initializing webcam..." });

  const initTasks = [
    initML({
      modelURL: MODEL_URL,
      onGestureCommitted: handleGestureCommit,
      onIntensity: (value) => {
        state.intensity = THREE.MathUtils.clamp(value, 0, 1);
      }
    })
  ];
  if (ENABLE_AUDIO) {
    initTasks.push(initAudio({ initialMode: state.mode }));
  }
  const results = await Promise.allSettled(initTasks);

  state.mlReady = results[0].status === "fulfilled";
  if (!state.mlReady) {
    console.error("[ML Init Error]", results[0].reason);
  }

  if (ENABLE_AUDIO) {
    const audioState = getAudioState();
    state.audioReady = audioState.ready;
    if (!state.audioReady) {
      console.warn("[Audio] AudioContext did not initialize.");
    }
  }

  const statusParts = [];
  if (ENABLE_AUDIO) {
    const a = getAudioState();
    statusParts.push(state.audioReady ? `Audio OK (${a.loadedSounds}/${a.totalSounds})` : "Audio unavailable");
  } else {
    statusParts.push("Audio: OFF");
  }
  statusParts.push(state.mlReady ? "ML OK" : "ML off (set MODEL_URL)");

  overlayEl.style.display = "none";
  updateHud({ world: "Loading...", status: statusParts.join(" | ") });
  startAnimationLoop();
  await beginWorldLoad();
});

dayButtonEl.addEventListener("click", () => {
  void requestModeTransition("DAY");
});
nightButtonEl.addEventListener("click", () => {
  void requestModeTransition("NIGHT");
});
cameraOrbitButtonEl.addEventListener("click", () => setCinematicCameraMode("ORBIT"));
cameraGlideButtonEl.addEventListener("click", () => setCinematicCameraMode("GLIDE"));
cameraDollyButtonEl.addEventListener("click", () => setCinematicCameraMode("DOLLY"));
cameraImpactButtonEl.addEventListener("click", () => requestImpact());
firefliesButtonEl.addEventListener("click", () => toggleFireflies());
summonButtonEl.addEventListener("click", () => toggleSummonParticles());
muteButtonEl.addEventListener("click", () => {
  state.muted = toggleMute();
  muteButtonEl.textContent = state.muted ? "Unmute" : "Mute";
});
volumeSliderEl.addEventListener("input", (event) => {
  const value = Number(event.target.value);
  state.volume = Number.isFinite(value) ? THREE.MathUtils.clamp(value, 0, 1) : 0.75;
  setMasterVolume(state.volume);
  hudVolumeEl.textContent = `${Math.round(state.volume * 100)}%`;
});

window.addEventListener("keydown", (event) => {
  if (!state.started) return;
  if (event.code === "Digit1") {
    void requestModeTransition("DAY");
  } else if (event.code === "Digit2") {
    void requestModeTransition("NIGHT");
  } else if (event.code === "KeyQ") {
    setCinematicCameraMode("ORBIT");
  } else if (event.code === "KeyW") {
    setCinematicCameraMode("GLIDE");
  } else if (event.code === "KeyE") {
    setCinematicCameraMode("DOLLY");
  } else if (event.code === "Space") {
    event.preventDefault();
    requestImpact();
  } else if (event.code === "KeyF") {
    toggleFireflies();
  } else if (event.code === "KeyP") {
    toggleSummonParticles();
  } else if (event.code === "KeyM") {
    state.muted = toggleMute();
    muteButtonEl.textContent = state.muted ? "Unmute" : "Mute";
  } else if (event.code === "KeyR" || event.code === "KeyG") {
    teleportIntoWorld();
  } else if (event.code === "KeyN") {
    state.noclip = !state.noclip;
    controls.enabled = state.noclip;
    updateHud({ status: `Noclip: ${state.noclip ? "ON (free fly)" : "OFF (camera rig)"}` });
  } else if (event.code.startsWith("Arrow")) {
    event.preventDefault();
    handleArrowNav(event);
  }
});

window.addEventListener("resize", onWindowResize);

const NAV_MOVE_STEP = 1.5;
const NAV_ROTATE_STEP = 0.04;
const NAV_PITCH_LIMIT = Math.PI * 0.45;

function handleArrowNav(event) {
  const shift = event.shiftKey;
  const ctrl = event.ctrlKey || event.metaKey;

  if (shift) {
    const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ");
    if (event.code === "ArrowLeft") euler.y += NAV_ROTATE_STEP;
    if (event.code === "ArrowRight") euler.y -= NAV_ROTATE_STEP;
    if (event.code === "ArrowUp") euler.x = Math.min(NAV_PITCH_LIMIT, euler.x + NAV_ROTATE_STEP);
    if (event.code === "ArrowDown") euler.x = Math.max(-NAV_PITCH_LIMIT, euler.x - NAV_ROTATE_STEP);
    camera.quaternion.setFromEuler(euler);
    return;
  }

  if (ctrl) {
    if (event.code === "ArrowUp") camera.position.y += NAV_MOVE_STEP;
    if (event.code === "ArrowDown") camera.position.y -= NAV_MOVE_STEP;
    return;
  }

  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  right.y = 0;
  right.normalize();

  if (event.code === "ArrowUp") camera.position.addScaledVector(forward, NAV_MOVE_STEP);
  if (event.code === "ArrowDown") camera.position.addScaledVector(forward, -NAV_MOVE_STEP);
  if (event.code === "ArrowLeft") camera.position.addScaledVector(right, -NAV_MOVE_STEP);
  if (event.code === "ArrowRight") camera.position.addScaledVector(right, NAV_MOVE_STEP);
}

function teleportIntoWorld() {
  if (!state.framedPosition || !state.framedTarget) {
    updateHud({ status: "World not loaded yet" });
    return;
  }
  camera.position.copy(state.framedPosition);
  camera.lookAt(state.framedTarget);
  controls.target.copy(state.framedTarget);
  controls.enabled = state.noclip;
  controls.update();
  if (!state.noclip) {
    initCameraRig({ camera, renderer, target: state.framedTarget });
  }
  updateHud({ status: "Teleported into world" });
}

function computeSpawn(worldRoot, center, radius) {
  const meshes = [];
  worldRoot.traverse((obj) => { if (obj.isMesh) meshes.push(obj); });

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3(center.x, center.y + radius, center.z);
  raycaster.set(origin, new THREE.Vector3(0, -1, 0));

  const hits = raycaster.intersectObjects(meshes, false);
  if (hits.length > 0) {
    const ground = hits[0].point;
    console.log(`[Spawn] Raycast hit ground at y=${ground.y.toFixed(2)}`);
    return new THREE.Vector3(ground.x, ground.y + radius * 0.08, ground.z + radius * 0.18);
  }

  console.warn("[Spawn] No raycast hit — fallback to center offset");
  return new THREE.Vector3(center.x, center.y + radius * 0.08, center.z + radius * 0.18);
}

async function beginWorldLoad() {
  updateHud({ world: "Loading...", status: `Loading ${WORLD_URL}` });

  try {
    const { world, box } = await loadWorld(scene, {
      worldUrl: WORLD_URL,
      targetMaxDimension: 10,
      onStatus: (text) => updateHud({ status: text })
    });

    state.worldLoaded = true;
    state.worldRoot = world;
    state.worldError = null;
    initEffects({ scene, renderer, lights, worldRoot: world });

    const worldCenter = box.getCenter(new THREE.Vector3());
    const worldSize = box.getSize(new THREE.Vector3());
    const radius = worldSize.length() * 0.5 || 5;

    console.log(
      `[World] size: ${worldSize.x.toFixed(2)} x ${worldSize.y.toFixed(2)} x ${worldSize.z.toFixed(2)}, radius: ${radius.toFixed(2)}, center: (${worldCenter.x.toFixed(2)}, ${worldCenter.y.toFixed(2)}, ${worldCenter.z.toFixed(2)})`
    );

    camera.near = Math.max(0.01, radius / 1000);
    camera.far = radius * 50;
    camera.updateProjectionMatrix();

    world.traverse((obj) => {
      if (!obj.isMesh) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) { if (m) m.side = THREE.DoubleSide; }
    });

    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(radius * 0.01, 0.05), 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true })
    );
    marker.position.copy(worldCenter);
    marker.name = "DebugCenterMarker";
    scene.add(marker);

    const spawnPos = computeSpawn(world, worldCenter, radius);
    state.framedPosition = spawnPos.clone();
    state.framedTarget = worldCenter.clone();

    camera.position.copy(spawnPos);
    camera.lookAt(worldCenter);

    controls.target.copy(worldCenter);
    controls.enabled = state.noclip;
    controls.update();
    initCameraRig({ camera, renderer, target: worldCenter });
    initParticles({ scene, target: worldCenter });

    const savedFogDensity = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : null;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.density = 0.001;
      setTimeout(() => {
        if (scene.fog instanceof THREE.FogExp2 && savedFogDensity !== null) {
          scene.fog.density = savedFogDensity;
        }
      }, 2000);
    }

    updateHud({ world: "Loaded", status: "Ready" });
  } catch (error) {
    state.worldLoaded = false;
    state.worldError = error instanceof Error ? error.message : String(error);
    updateHud({
      world: "Missing or failed",
      status: state.worldError
    });
    console.error("[World Load Error]", state.worldError);
  }
}

let rafId = 0;
const clock = new THREE.Clock();
let fpsAccMs = 0;
let fpsFrames = 0;
let hudAccMs = 0;
let mlInFlight = false;

function startAnimationLoop() {
  if (state.animationActive) return;
  state.animationActive = true;

  const animate = () => {
    rafId = requestAnimationFrame(animate);

    const dt = clock.getDelta();
    const dtMs = dt * 1000;
    hudAccMs += dtMs;
    fpsAccMs += dt * 1000;
    fpsFrames += 1;

    if (fpsAccMs >= 400) {
      const fps = Math.round((fpsFrames * 1000) / fpsAccMs);
      updateHud({ fps: String(fps) });
      fpsAccMs = 0;
      fpsFrames = 0;
    }

    if (state.mlReady && !mlInFlight) {
      mlInFlight = true;
      updateML()
        .then((mlState) => {
          state.mlGesture = mlState.topClass;
          state.mlProb = mlState.topProb;
          state.intensity = mlState.intensity;
        })
        .catch((error) => {
          console.error("[ML Update Error]", error);
        })
        .finally(() => {
          mlInFlight = false;
        });
    }

    let camState = getCameraRigState();
    if (state.noclip || controls.enabled) {
      controls.update();
    } else {
      updateCameraRig(dt, state.intensity);
      camState = getCameraRigState();
    }

    updateEffects(dt, {
      intensity: state.intensity,
      impactActive: camState.impactActive,
      cameraMode: camState.mode
    });

    const fxState = getEffectsState();
    updateParticles(dt, state.intensity, {
      dayNight: fxState.mode,
      cameraMode: camState.mode,
      impactActive: camState.impactActive
    });

    if (hudAccMs >= 140) {
      syncVisualHud();
      hudAccMs = 0;
    }

    renderer.render(scene, camera);
  };

  animate();
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function updateHud({ world, status, fps } = {}) {
  if (world !== undefined) hudWorldEl.textContent = world;
  if (status !== undefined) hudStatusEl.textContent = status;
  if (fps !== undefined) hudFpsEl.textContent = fps;
}

function createLightsRig(targetScene) {
  const directional = new THREE.DirectionalLight("#fff7e6", 1.6);
  directional.position.set(8, 14, 6);
  directional.castShadow = true;
  directional.shadow.mapSize.set(2048, 2048);
  directional.shadow.camera.near = 0.1;
  directional.shadow.camera.far = 80;
  directional.shadow.camera.left = -20;
  directional.shadow.camera.right = 20;
  directional.shadow.camera.top = 20;
  directional.shadow.camera.bottom = -20;
  directional.shadow.bias = -0.0002;
  targetScene.add(directional);

  const fill = new THREE.HemisphereLight("#d4e7ff", "#5f6980", 0.8);
  fill.position.set(0, 18, 0);
  targetScene.add(fill);

  return { directional, fill };
}

function addSubtleGround(targetScene) {
  const geometry = new THREE.PlaneGeometry(120, 120);
  const material = new THREE.MeshStandardMaterial({
    color: "#32435f",
    roughness: 0.95,
    metalness: 0.02
  });
  const ground = new THREE.Mesh(geometry, material);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  ground.receiveShadow = true;
  ground.name = "GroundPlane";
  targetScene.add(ground);
}

// Placeholder state machine hook for future experiment steps.
export function getExperimentState() {
  return { ...state, rafId };
}

async function requestModeTransition(mode) {
  if (!state.started) return;
  if (mode !== "DAY" && mode !== "NIGHT") return;
  if (state.mode === mode) return;

  updateHud({ status: `Transitioning to ${mode}...` });
  const changed = await transitionTo(mode);
  if (changed) {
    state.mode = mode;
    if (ENABLE_AUDIO && state.audioReady) setAudioMode(mode, { duration: 0.85 });
  }
  updateHud({ status: "Ready" });
}

function syncVisualHud() {
  const fx = getEffectsState();
  const cam = getCameraRigState();
  const particles = getParticleState();
  const audio = getAudioState();
  const ml = getMLState();

  state.mode = fx.mode;
  state.cameraMode = cam.mode;
  state.firefliesOn = particles.fireflies;
  state.summonOn = particles.summon;
  state.mlGesture = ml.topClass;
  state.mlProb = ml.topProb;
  if (state.mlReady) {
    state.intensity = ml.intensity;
  }

  hudModeEl.textContent = fx.mode;
  hudFogEl.textContent = fx.fogDensity.toFixed(3);
  hudExposureEl.textContent = fx.exposure.toFixed(2);
  hudCameraModeEl.textContent = cam.mode;
  hudGestureEl.textContent = state.mlGesture;
  hudGestureProbEl.textContent = state.mlProb.toFixed(2);
  hudIntensityEl.textContent = state.intensity.toFixed(2);
  hudImpactCooldownEl.textContent = `${cam.impactCooldown.toFixed(2)}s`;
  hudFirefliesEl.textContent = particles.fireflies ? "On" : "Off";
  hudSummonEl.textContent = particles.summon ? "On" : "Off";
  hudParticleCountEl.textContent = `${particles.particleCount} / ${particles.totalCount}`;
  hudFxModeEl.textContent = fx.fxPipeline;
  hudAudioStateEl.textContent = !ENABLE_AUDIO
    ? "OFF"
    : audio.ready
      ? `${audio.mode} ${audio.muted ? "(Muted)" : "(Live)"} [${audio.loadedSounds}/${audio.totalSounds}]`
      : "Not initialized";
  hudVolumeEl.textContent = `${Math.round(audio.volume * 100)}%`;

  if (cam.impactActive) {
    hudStatusEl.textContent = "Impact pulse active";
  } else if (hudStatusEl.textContent === "Impact pulse active") {
    hudStatusEl.textContent = "Ready";
  }
}

function setCinematicCameraMode(mode) {
  setCameraMode(mode);
  state.cameraMode = mode;
  updateHud({ status: `Camera mode: ${mode}` });
}

function requestImpact() {
  const accepted = triggerImpact();
  if (accepted) {
    playImpact();
    updateHud({ status: "Impact pulse triggered" });
  } else {
    const cam = getCameraRigState();
    updateHud({
      status: `Impact cooling down (${cam.impactCooldown.toFixed(2)}s)`
    });
  }
}

function toggleFireflies() {
  state.firefliesOn = !state.firefliesOn;
  setFirefliesEnabled(state.firefliesOn);
  updateHud({
    status: `Fireflies ${state.firefliesOn ? "enabled" : "disabled"}`
  });
}

function toggleSummonParticles() {
  state.summonOn = toggleSummon();
  if (state.summonOn) {
    playSummon();
  }
  updateHud({
    status: `Summon ${state.summonOn ? "enabled" : "disabled"}`
  });
}

async function handleGestureCommit(className) {
  if (!className || className === "IDLE") return;

  if (className === GESTURE_CLASS_A) {
    await requestModeTransition("DAY");
    setCinematicCameraMode("ORBIT");
    setFirefliesEnabled(true);
    setSummonEnabled(false);
    state.summonOn = false;
    updateHud({ status: "Gesture A -> Day + Orbit" });
    return;
  }

  if (className === GESTURE_CLASS_B) {
    await requestModeTransition("NIGHT");
    setCinematicCameraMode("GLIDE");
    setFirefliesEnabled(true);
    updateHud({ status: "Gesture B -> Night + Glide" });
    return;
  }

  if (className === GESTURE_CLASS_C) {
    requestImpact();
    updateHud({ status: "Gesture C -> Impact" });
    return;
  }

  if (className === GESTURE_CLASS_D) {
    toggleSummonParticles();
    updateHud({ status: "Gesture D -> Summon toggle" });
  }
}
