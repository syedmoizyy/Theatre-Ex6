import * as THREE from "three";

const CONFIG = {
  particleCount: 4600,
  fireflies: {
    maxOpacity: 0.72,
    baseSize: 0.09
  },
  summon: {
    maxOpacity: 0.9,
    baseSize: 0.13
  },
  fadeSpeed: 4.5
};

const state = {
  scene: null,
  target: new THREE.Vector3(0, 1.5, 0),
  points: null,
  geometry: null,
  material: null,
  positionAttr: null,
  colorAttr: null,
  count: CONFIG.particleCount,
  time: 0,
  firefliesEnabled: true,
  summonEnabled: false,
  firefliesOpacity: 0,
  summonOpacity: 0,
  seeds: null,
  activeCount: 0
};

const temp = {
  fireflyPos: new THREE.Vector3(),
  summonPos: new THREE.Vector3(),
  outPos: new THREE.Vector3(),
  dayColor: new THREE.Color("#e9f6a8"),
  nightColor: new THREE.Color("#8fd1ff"),
  summonColor: new THREE.Color("#9e6dff"),
  mixedColor: new THREE.Color()
};

export function initParticles({ scene, target }) {
  state.scene = scene;
  if (target) state.target.copy(target);

  if (state.points) {
    state.scene?.remove(state.points);
    state.geometry?.dispose();
    state.material?.dispose();
  }

  state.geometry = new THREE.BufferGeometry();
  state.material = new THREE.PointsMaterial({
    size: CONFIG.fireflies.baseSize,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    sizeAttenuation: true
  });

  const positions = new Float32Array(state.count * 3);
  const colors = new Float32Array(state.count * 3);
  state.seeds = {
    angle: new Float32Array(state.count),
    radius: new Float32Array(state.count),
    height: new Float32Array(state.count),
    speed: new Float32Array(state.count),
    phase: new Float32Array(state.count)
  };

  for (let i = 0; i < state.count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 2.2 + Math.random() * 8.8;
    const height = -0.2 + Math.random() * 5.5;
    const speed = 0.08 + Math.random() * 0.45;
    const phase = Math.random() * Math.PI * 2;

    state.seeds.angle[i] = angle;
    state.seeds.radius[i] = radius;
    state.seeds.height[i] = height;
    state.seeds.speed[i] = speed;
    state.seeds.phase[i] = phase;

    const ix = i * 3;
    positions[ix] = state.target.x + Math.cos(angle) * radius;
    positions[ix + 1] = state.target.y + height;
    positions[ix + 2] = state.target.z + Math.sin(angle) * radius;

    colors[ix] = 0.6;
    colors[ix + 1] = 0.8;
    colors[ix + 2] = 1.0;
  }

  state.positionAttr = new THREE.BufferAttribute(positions, 3);
  state.colorAttr = new THREE.BufferAttribute(colors, 3);
  state.geometry.setAttribute("position", state.positionAttr);
  state.geometry.setAttribute("color", state.colorAttr);
  state.points = new THREE.Points(state.geometry, state.material);
  state.points.name = "SpellParticles";
  state.scene.add(state.points);

  state.time = 0;
  state.firefliesOpacity = state.firefliesEnabled ? CONFIG.fireflies.maxOpacity : 0;
  state.summonOpacity = state.summonEnabled ? CONFIG.summon.maxOpacity : 0;
  state.activeCount = state.firefliesEnabled || state.summonEnabled ? state.count : 0;
}

export function setFirefliesEnabled(enabled) {
  state.firefliesEnabled = Boolean(enabled);
}

export function toggleSummon() {
  state.summonEnabled = !state.summonEnabled;
  return state.summonEnabled;
}

export function setSummonEnabled(enabled) {
  state.summonEnabled = Boolean(enabled);
}

export function update(dt, intensity, mode) {
  if (!state.points || !state.positionAttr || !state.colorAttr) return;

  state.time += dt;
  const targetIntensity = THREE.MathUtils.clamp(intensity ?? 0.5, 0, 1);
  const dayNight = mode?.dayNight === "NIGHT" ? "NIGHT" : "DAY";
  const impactBoost = mode?.impactActive ? 0.35 : 0.0;
  const cameraFactor = mode?.cameraMode === "DOLLY" ? 1.1 : mode?.cameraMode === "GLIDE" ? 0.92 : 1.0;

  const desiredFireflyOpacity = state.firefliesEnabled ? CONFIG.fireflies.maxOpacity : 0;
  const desiredSummonOpacity = state.summonEnabled ? CONFIG.summon.maxOpacity : 0;

  state.firefliesOpacity = damp(state.firefliesOpacity, desiredFireflyOpacity, CONFIG.fadeSpeed, dt);
  state.summonOpacity = damp(state.summonOpacity, desiredSummonOpacity, CONFIG.fadeSpeed, dt);

  const summonBlend = THREE.MathUtils.clamp(
    (state.summonOpacity / Math.max(CONFIG.summon.maxOpacity, 0.0001)) * (0.3 + targetIntensity * 0.85),
    0,
    1
  );
  const positions = state.positionAttr.array;
  const colors = state.colorAttr.array;

  for (let i = 0; i < state.count; i += 1) {
    const angle = state.seeds.angle[i];
    const radius = state.seeds.radius[i] * (0.65 + targetIntensity * 0.55);
    const speed = state.seeds.speed[i] * cameraFactor;
    const phase = state.seeds.phase[i];

    temp.fireflyPos.set(
      state.target.x + Math.cos(angle + state.time * speed) * radius + Math.sin(state.time * 0.55 + phase) * 0.35,
      state.target.y + state.seeds.height[i] + Math.sin(state.time * 0.9 + phase) * (0.18 + targetIntensity * 0.42),
      state.target.z + Math.sin(angle + state.time * speed) * radius + Math.cos(state.time * 0.5 + phase) * 0.35
    );

    const spiralAngle = angle * 3.4 + state.time * (2.0 + targetIntensity * 3.6) + phase;
    const spiralRadius =
      (0.6 + (i % 37) / 37) * (1.8 + targetIntensity * 3.8) * (0.35 + Math.abs(Math.sin(state.time * 0.7 + phase)));
    const spiralHeight = (((i % 97) / 97) - 0.5) * (3.8 + targetIntensity * 7.2);

    temp.summonPos.set(
      state.target.x + Math.cos(spiralAngle) * spiralRadius,
      state.target.y + spiralHeight + Math.sin(state.time * 3.2 + phase) * 0.45,
      state.target.z + Math.sin(spiralAngle) * spiralRadius
    );

    temp.outPos.copy(temp.fireflyPos).lerp(temp.summonPos, summonBlend);

    const ix = i * 3;
    positions[ix] = temp.outPos.x;
    positions[ix + 1] = temp.outPos.y;
    positions[ix + 2] = temp.outPos.z;

    temp.mixedColor.copy(dayNight === "NIGHT" ? temp.nightColor : temp.dayColor);
    if (summonBlend > 0.02) {
      temp.mixedColor.lerp(temp.summonColor, summonBlend * 0.85);
    }
    colors[ix] = temp.mixedColor.r;
    colors[ix + 1] = temp.mixedColor.g;
    colors[ix + 2] = temp.mixedColor.b;
  }

  state.positionAttr.needsUpdate = true;
  state.colorAttr.needsUpdate = true;

  const opacity = THREE.MathUtils.clamp(
    state.firefliesOpacity + state.summonOpacity * 0.92 + impactBoost,
    0,
    0.96
  );
  state.material.opacity = opacity;
  state.material.size = THREE.MathUtils.lerp(
    CONFIG.fireflies.baseSize,
    CONFIG.summon.baseSize + impactBoost * 0.05,
    summonBlend
  );

  const activity = Math.max(
    state.firefliesOpacity / Math.max(CONFIG.fireflies.maxOpacity, 0.0001),
    state.summonOpacity / Math.max(CONFIG.summon.maxOpacity, 0.0001)
  );
  state.activeCount = Math.round(state.count * activity);
}

export function getParticleState() {
  return {
    fireflies: state.firefliesEnabled,
    summon: state.summonEnabled,
    particleCount: state.activeCount,
    totalCount: state.count
  };
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}
