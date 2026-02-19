import * as THREE from "three";

const _tmpColor = new THREE.Color();
const _tmpVec3 = new THREE.Vector3();

const CONFIG = {
  transition: {
    fadeOutMs: 200,
    fadeInMs: 350,
    tweenLerpStrength: 6.5
  },
  emissive: {
    boostIntensity: 0.28,
    maxIntensity: 2.0,
    tintColor: "#4967b8",
    tintMix: 0.2
  },
  atmosphere: {
    overlaySmoothing: 5.5,
    flashDecay: 7.5,
    dayVignette: 0.2,
    nightVignette: 0.36
  },
  presets: {
    DAY: {
      directionalIntensity: 2.25,
      directionalColor: "#ffe4bf",
      directionalPosition: [9, 15, 8],
      fillIntensity: 0.75,
      fillSkyColor: "#d4e7ff",
      fillGroundColor: "#5f6980",
      fogColor: "#9db5cf",
      fogDensity: 0.022,
      backgroundColor: "#a9c9ee",
      exposure: 1.12,
      colorGrade: { hueRotate: 0, saturation: 1.0, brightness: 1.0 }
    },
    NIGHT: {
      directionalIntensity: 0.42,
      directionalColor: "#9fc1ff",
      directionalPosition: [-7, 10, -5],
      fillIntensity: 0.2,
      fillSkyColor: "#2c3e64",
      fillGroundColor: "#0f1629",
      fogColor: "#10213d",
      fogDensity: 0.068,
      backgroundColor: "#060d18",
      exposure: 0.78,
      colorGrade: { hueRotate: 6, saturation: 0.9, brightness: 0.92 }
    }
  }
};

const state = {
  scene: null,
  renderer: null,
  lights: null,
  worldRoot: null,
  transitionEl: null,
  atmosphereEl: null,
  impactFlashEl: null,
  currentMode: "DAY",
  targetMode: "DAY",
  transitionActive: false,
  fallbackMode: "Overlay Fallback",
  prevImpactActive: false,
  flashAmount: 0,
  godRayMesh: null,
  materialOriginals: new WeakMap(),
  current: {
    directionalIntensity: CONFIG.presets.DAY.directionalIntensity,
    fillIntensity: CONFIG.presets.DAY.fillIntensity,
    fogDensity: CONFIG.presets.DAY.fogDensity,
    exposure: CONFIG.presets.DAY.exposure,
    hueRotate: CONFIG.presets.DAY.colorGrade.hueRotate,
    saturation: CONFIG.presets.DAY.colorGrade.saturation,
    brightness: CONFIG.presets.DAY.colorGrade.brightness,
    directionalColor: new THREE.Color(CONFIG.presets.DAY.directionalColor),
    fillSkyColor: new THREE.Color(CONFIG.presets.DAY.fillSkyColor),
    fillGroundColor: new THREE.Color(CONFIG.presets.DAY.fillGroundColor),
    fogColor: new THREE.Color(CONFIG.presets.DAY.fogColor),
    backgroundColor: new THREE.Color(CONFIG.presets.DAY.backgroundColor),
    directionalPosition: new THREE.Vector3(...CONFIG.presets.DAY.directionalPosition),
    vignette: CONFIG.atmosphere.dayVignette,
    tintStrength: 0.08
  }
};

export function initEffects({ scene, renderer, lights, worldRoot }) {
  state.scene = scene;
  state.renderer = renderer;
  state.lights = lights;
  state.transitionEl = document.getElementById("transition-fade");
  state.atmosphereEl = document.getElementById("atmosphere-overlay");
  state.impactFlashEl = document.getElementById("impact-flash");

  if (!(scene.fog instanceof THREE.FogExp2)) {
    scene.fog = new THREE.FogExp2("#9db5cf", CONFIG.presets.DAY.fogDensity);
  }

  if (worldRoot) {
    state.worldRoot = worldRoot;
    cacheOriginalMaterials(worldRoot);
    // Reapply emissive styling for the active mode after new world load.
    applyNightEmissiveBoost(state.currentMode === "NIGHT");
  }

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  ensureGodRayMesh();

  applyPresetToTargets(state.currentMode, true);
  applyCurrentValuesToScene();
  updateOverlayLayer(0.5, false);
}

export function setDay(immediate = false) {
  state.targetMode = "DAY";
  state.currentMode = "DAY";
  applyPresetToTargets("DAY", immediate);
  applyNightEmissiveBoost(false);
}

export function setNight(immediate = false) {
  state.targetMode = "NIGHT";
  state.currentMode = "NIGHT";
  applyPresetToTargets("NIGHT", immediate);
  applyNightEmissiveBoost(true);
}

export async function transitionTo(mode) {
  const normalized = mode === "NIGHT" ? "NIGHT" : "DAY";
  if (state.transitionActive || normalized === state.currentMode) {
    return false;
  }

  state.transitionActive = true;

  await fadeTo(1, CONFIG.transition.fadeOutMs);
  if (normalized === "NIGHT") {
    setNight(false);
  } else {
    setDay(false);
  }
  await wait(20);
  await fadeTo(0, CONFIG.transition.fadeInMs);

  state.transitionActive = false;
  return true;
}

export function updateEffects(deltaSeconds, context = {}) {
  if (!state.scene || !state.renderer || !state.lights) return;

  const preset = CONFIG.presets[state.targetMode];
  const intensity = THREE.MathUtils.clamp(context.intensity ?? 0.5, 0, 1);
  const impactActive = Boolean(context.impactActive);
  const t = 1 - Math.exp(-deltaSeconds * CONFIG.transition.tweenLerpStrength);

  state.current.directionalIntensity = THREE.MathUtils.lerp(
    state.current.directionalIntensity,
    preset.directionalIntensity,
    t
  );
  state.current.fillIntensity = THREE.MathUtils.lerp(
    state.current.fillIntensity,
    preset.fillIntensity,
    t
  );
  state.current.fogDensity = THREE.MathUtils.lerp(
    state.current.fogDensity,
    preset.fogDensity,
    t
  );
  state.current.exposure = THREE.MathUtils.lerp(
    state.current.exposure,
    preset.exposure,
    t
  );
  state.current.hueRotate = THREE.MathUtils.lerp(
    state.current.hueRotate,
    preset.colorGrade.hueRotate,
    t
  );
  state.current.saturation = THREE.MathUtils.lerp(
    state.current.saturation,
    preset.colorGrade.saturation,
    t
  );
  state.current.brightness = THREE.MathUtils.lerp(
    state.current.brightness,
    preset.colorGrade.brightness,
    t
  );

  state.current.directionalColor.lerp(_tmpColor.set(preset.directionalColor), t);
  state.current.fillSkyColor.lerp(_tmpColor.set(preset.fillSkyColor), t);
  state.current.fillGroundColor.lerp(_tmpColor.set(preset.fillGroundColor), t);
  state.current.fogColor.lerp(_tmpColor.set(preset.fogColor), t);
  state.current.backgroundColor.lerp(_tmpColor.set(preset.backgroundColor), t);
  state.current.directionalPosition.lerp(
    _tmpVec3.set(...preset.directionalPosition),
    t
  );
  const targetVignette =
    state.targetMode === "NIGHT"
      ? CONFIG.atmosphere.nightVignette + intensity * 0.05
      : CONFIG.atmosphere.dayVignette + intensity * 0.03;
  const targetTintStrength =
    state.targetMode === "NIGHT" ? 0.12 + intensity * 0.08 : 0.06 + intensity * 0.04;
  state.current.vignette = THREE.MathUtils.lerp(
    state.current.vignette,
    targetVignette,
    1 - Math.exp(-deltaSeconds * CONFIG.atmosphere.overlaySmoothing)
  );
  state.current.tintStrength = THREE.MathUtils.lerp(
    state.current.tintStrength,
    targetTintStrength,
    1 - Math.exp(-deltaSeconds * CONFIG.atmosphere.overlaySmoothing)
  );

  if (impactActive && !state.prevImpactActive) {
    state.flashAmount = 1;
  }
  state.prevImpactActive = impactActive;
  state.flashAmount = Math.max(0, state.flashAmount - deltaSeconds * CONFIG.atmosphere.flashDecay);

  applyCurrentValuesToScene();
  updateOverlayLayer(intensity, impactActive);
}

export function getEffectsState() {
  return {
    mode: state.currentMode,
    fogDensity: state.current.fogDensity,
    exposure: state.current.exposure,
    transitionActive: state.transitionActive,
    fxPipeline: state.fallbackMode
  };
}

function applyPresetToTargets(mode, immediate) {
  const preset = CONFIG.presets[mode];
  if (!immediate) return;

  state.current.directionalIntensity = preset.directionalIntensity;
  state.current.fillIntensity = preset.fillIntensity;
  state.current.fogDensity = preset.fogDensity;
  state.current.exposure = preset.exposure;
  state.current.hueRotate = preset.colorGrade.hueRotate;
  state.current.saturation = preset.colorGrade.saturation;
  state.current.brightness = preset.colorGrade.brightness;
  state.current.directionalColor.set(preset.directionalColor);
  state.current.fillSkyColor.set(preset.fillSkyColor);
  state.current.fillGroundColor.set(preset.fillGroundColor);
  state.current.fogColor.set(preset.fogColor);
  state.current.backgroundColor.set(preset.backgroundColor);
  state.current.directionalPosition.set(...preset.directionalPosition);
  state.current.vignette =
    mode === "NIGHT" ? CONFIG.atmosphere.nightVignette : CONFIG.atmosphere.dayVignette;
  state.current.tintStrength = mode === "NIGHT" ? 0.12 : 0.08;
}

function applyCurrentValuesToScene() {
  const { scene, renderer, lights } = state;
  if (!scene || !renderer || !lights) return;

  lights.directional.intensity = state.current.directionalIntensity;
  lights.directional.color.copy(state.current.directionalColor);
  lights.directional.position.copy(state.current.directionalPosition);
  if (state.godRayMesh) {
    updateGodRayTransform();
  }

  lights.fill.intensity = state.current.fillIntensity;
  if (lights.fill.isHemisphereLight) {
    lights.fill.color.copy(state.current.fillSkyColor);
    lights.fill.groundColor.copy(state.current.fillGroundColor);
  } else {
    lights.fill.color.copy(state.current.fillSkyColor);
  }

  if (scene.background && scene.background.isColor) {
    scene.background.copy(state.current.backgroundColor);
  } else {
    scene.background = state.current.backgroundColor.clone();
  }

  if (scene.fog instanceof THREE.FogExp2) {
    scene.fog.color.copy(state.current.fogColor);
    scene.fog.density = state.current.fogDensity;
  }

  renderer.toneMappingExposure = state.current.exposure;
  renderer.domElement.style.filter =
    `hue-rotate(${state.current.hueRotate.toFixed(2)}deg) ` +
    `saturate(${state.current.saturation.toFixed(3)}) ` +
    `brightness(${state.current.brightness.toFixed(3)})`;
}

function updateOverlayLayer(intensity, impactActive) {
  if (state.atmosphereEl) {
    const tintRgb = state.targetMode === "NIGHT" ? "32,73,142" : "227,191,145";
    const atmosphereBoost = impactActive ? 0.03 : 0;
    state.atmosphereEl.style.setProperty("--vignette", state.current.vignette.toFixed(3));
    state.atmosphereEl.style.setProperty(
      "--tint-opacity",
      (state.current.tintStrength + atmosphereBoost).toFixed(3)
    );
    state.atmosphereEl.style.setProperty("--tint-rgb", tintRgb);
    state.atmosphereEl.style.setProperty("--grain-opacity", (0.02 + intensity * 0.02).toFixed(3));
  }

  if (state.impactFlashEl) {
    const flashOpacity = (state.flashAmount * 0.42).toFixed(3);
    state.impactFlashEl.style.opacity = flashOpacity;
  }
}

function cacheOriginalMaterials(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of materials) {
      if (!material || !material.isMeshStandardMaterial) continue;
      if (!state.materialOriginals.has(material)) {
        state.materialOriginals.set(material, {
          emissive: material.emissive.clone(),
          emissiveIntensity: material.emissiveIntensity ?? 1
        });
      }
    }
  });
}

function applyNightEmissiveBoost(enableNightBoost) {
  if (!state.worldRoot) return;
  const tint = new THREE.Color(CONFIG.emissive.tintColor);

  state.worldRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

    for (const material of materials) {
      if (!material || !material.isMeshStandardMaterial) continue;
      const original = state.materialOriginals.get(material);
      if (!original) continue;

      if (enableNightBoost) {
        material.emissive.copy(original.emissive).lerp(tint, CONFIG.emissive.tintMix);
        material.emissiveIntensity = Math.min(
          original.emissiveIntensity + CONFIG.emissive.boostIntensity,
          CONFIG.emissive.maxIntensity
        );
      } else {
        material.emissive.copy(original.emissive);
        material.emissiveIntensity = original.emissiveIntensity;
      }

      material.needsUpdate = true;
    }
  });
}

function ensureGodRayMesh() {
  if (state.godRayMesh || !state.scene || !state.lights?.directional) return;

  const geometry = new THREE.ConeGeometry(2.0, 8.0, 18, 1, true);
  const material = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#dce8ff"),
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  const cone = new THREE.Mesh(geometry, material);
  cone.name = "FakeGodRay";
  state.scene.add(cone);
  state.godRayMesh = cone;
  updateGodRayTransform();
}

function updateGodRayTransform() {
  if (!state.godRayMesh || !state.lights?.directional) return;

  const lightPos = state.lights.directional.position;
  const target = new THREE.Vector3(0, 1.1, 0);
  const direction = target.clone().sub(lightPos).normalize();

  state.godRayMesh.position.copy(lightPos).addScaledVector(direction, 1.8);
  state.godRayMesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.clone().normalize()
  );
  state.godRayMesh.scale.setScalar(state.currentMode === "NIGHT" ? 1.15 : 0.9);
  state.godRayMesh.material.opacity = state.currentMode === "NIGHT" ? 0.13 : 0.08;
}

async function fadeTo(targetOpacity, durationMs) {
  const fadeEl = state.transitionEl;
  if (!fadeEl) return;

  fadeEl.style.transition = `opacity ${durationMs}ms ease`;
  // Force style recalc so transition always applies.
  void fadeEl.offsetHeight;
  fadeEl.style.opacity = String(targetOpacity);

  return new Promise((resolve) => {
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      fadeEl.removeEventListener("transitionend", onEnd);
      resolve();
    };

    const onEnd = (event) => {
      if (event.target === fadeEl) finish();
    };

    fadeEl.addEventListener("transitionend", onEnd);
    window.setTimeout(finish, durationMs + 60);
  });
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
