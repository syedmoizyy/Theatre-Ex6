import * as THREE from "three";

const CONFIG = {
  baseFov: 50,
  minRadius: 3.8,
  maxRadius: 15.0,
  positionSmoothing: 7.0,
  targetSmoothing: 8.0,
  rotationSmoothing: 10.0,
  fovSmoothing: 7.0,
  impact: {
    cooldownSeconds: 1.1,
    durationSeconds: 1.1,
    shakeAmplitude: 0.32,
    fovPunchDegrees: 11
  }
};

const state = {
  camera: null,
  renderer: null,
  mode: "ORBIT",
  targetMode: "ORBIT",
  time: 0,
  orbitAngle: 0.4,
  smoothedIntensity: 0.5,
  currentRadius: 10,
  currentHeight: 4,
  currentSpeed: 0.2,
  desiredPosition: new THREE.Vector3(),
  currentTarget: new THREE.Vector3(0, 1.5, 0),
  baseTarget: new THREE.Vector3(0, 1.5, 0),
  helperObject: new THREE.Object3D(),
  impactCooldown: 0,
  impactTimeLeft: 0,
  impactDuration: CONFIG.impact.durationSeconds
};

const temp = {
  vecA: new THREE.Vector3(),
  vecB: new THREE.Vector3(),
  vecC: new THREE.Vector3()
};

export function initCameraRig({ camera, renderer, target }) {
  state.camera = camera;
  state.renderer = renderer;
  if (target) {
    state.baseTarget.copy(target);
    state.currentTarget.copy(target);
  }

  camera.fov = CONFIG.baseFov;
  camera.updateProjectionMatrix();
}

export function setMode(mode) {
  if (mode !== "ORBIT" && mode !== "DOLLY" && mode !== "GLIDE") return;
  state.targetMode = mode;
}

export function triggerImpact() {
  if (state.impactCooldown > 0) return false;

  state.impactCooldown = CONFIG.impact.cooldownSeconds;
  state.impactDuration = 0.8 + Math.random() * 0.7;
  state.impactTimeLeft = state.impactDuration;
  return true;
}

export function update(dt, intensity = 0.5) {
  if (!state.camera) return;

  const clampedIntensity = THREE.MathUtils.clamp(intensity, 0, 1);
  state.time += dt;
  state.smoothedIntensity = damp(
    state.smoothedIntensity,
    clampedIntensity,
    10.0,
    dt
  );

  state.mode = state.targetMode;
  if (state.impactCooldown > 0) {
    state.impactCooldown = Math.max(0, state.impactCooldown - dt);
  }
  if (state.impactTimeLeft > 0) {
    state.impactTimeLeft = Math.max(0, state.impactTimeLeft - dt);
  }

  const desired = getDesiredProfile(state.mode, state.smoothedIntensity, state.time);
  state.currentRadius = damp(state.currentRadius, desired.radius, 5.2, dt);
  state.currentHeight = damp(state.currentHeight, desired.height, 4.8, dt);
  state.currentSpeed = damp(state.currentSpeed, desired.angularSpeed, 4.8, dt);
  state.orbitAngle += state.currentSpeed * dt;

  const radius = THREE.MathUtils.clamp(
    state.currentRadius,
    CONFIG.minRadius,
    CONFIG.maxRadius
  );

  temp.vecA.set(
    Math.cos(state.orbitAngle) * radius,
    state.currentHeight,
    Math.sin(state.orbitAngle) * radius
  );

  const drift = desired.drift;
  temp.vecB.set(
    Math.sin(state.time * drift.lateralFreq + 0.7) * drift.lateralAmp,
    Math.sin(state.time * drift.verticalFreq) * drift.verticalAmp,
    Math.cos(state.time * drift.forwardFreq + 1.3) * drift.forwardAmp
  );

  state.desiredPosition.copy(state.baseTarget).add(temp.vecA).add(temp.vecB);
  state.currentTarget.lerp(state.baseTarget, 1 - Math.exp(-dt * CONFIG.targetSmoothing));

  const impact = computeImpact(state.time, state.impactTimeLeft, state.impactDuration);
  if (impact.amplitude > 0) {
    temp.vecC.set(
      Math.sin(state.time * 57.1) * impact.amplitude,
      Math.sin(state.time * 49.3 + 1.2) * impact.amplitude,
      Math.cos(state.time * 53.7 + 0.35) * impact.amplitude
    );
    state.desiredPosition.add(temp.vecC);
  }

  const posAlpha = 1 - Math.exp(-dt * CONFIG.positionSmoothing);
  state.camera.position.lerp(state.desiredPosition, posAlpha);

  state.helperObject.position.copy(state.camera.position);
  state.helperObject.lookAt(state.currentTarget);
  const rotAlpha = 1 - Math.exp(-dt * CONFIG.rotationSmoothing);
  state.camera.quaternion.slerp(state.helperObject.quaternion, rotAlpha);

  const desiredFov = CONFIG.baseFov + desired.fovBias + impact.fovPunch;
  state.camera.fov = damp(state.camera.fov, desiredFov, CONFIG.fovSmoothing, dt);
  state.camera.updateProjectionMatrix();
}

export function getCameraRigState() {
  return {
    mode: state.mode,
    targetMode: state.targetMode,
    impactCooldown: state.impactCooldown,
    impactActive: state.impactTimeLeft > 0,
    intensity: state.smoothedIntensity
  };
}

function getDesiredProfile(mode, intensity, time) {
  if (mode === "DOLLY") {
    const pulse = Math.sin(time * (0.85 + intensity * 1.2));
    return {
      radius: 7.6 - intensity * 3.2 + pulse * (0.42 + intensity * 0.9),
      height: 2.2 + intensity * 1.2,
      angularSpeed: 0.08 + intensity * 0.12,
      fovBias: -1.0 - intensity * 2.3,
      drift: {
        lateralAmp: 0.22 + intensity * 0.35,
        verticalAmp: 0.1,
        forwardAmp: 0.14,
        lateralFreq: 0.6,
        verticalFreq: 0.42,
        forwardFreq: 0.52
      }
    };
  }

  if (mode === "GLIDE") {
    return {
      radius: 10.4 - intensity * 1.2,
      height: 2.7 + intensity * 0.55,
      angularSpeed: 0.045 + intensity * 0.08,
      fovBias: 0.8,
      drift: {
        lateralAmp: 1.2 + intensity * 2.2,
        verticalAmp: 0.18 + intensity * 0.2,
        forwardAmp: 0.6 + intensity * 1.0,
        lateralFreq: 0.38,
        verticalFreq: 0.48,
        forwardFreq: 0.29
      }
    };
  }

  return {
    radius: 11.2 - intensity * 2.6,
    height: 3.8 + intensity * 1.4,
    angularSpeed: 0.17 + intensity * 0.34,
    fovBias: 0,
    drift: {
      lateralAmp: 0.22,
      verticalAmp: 0.08,
      forwardAmp: 0.22,
      lateralFreq: 0.62,
      verticalFreq: 0.38,
      forwardFreq: 0.42
    }
  };
}

function computeImpact(time, impactTimeLeft, impactDuration) {
  if (impactTimeLeft <= 0) {
    return { amplitude: 0, fovPunch: 0 };
  }

  const progress = 1 - impactTimeLeft / impactDuration;
  const decay = Math.pow(1 - progress, 2);
  const amplitude = CONFIG.impact.shakeAmplitude * decay;
  const fovPunch = Math.sin(progress * Math.PI) * CONFIG.impact.fovPunchDegrees * decay;

  return {
    amplitude: amplitude * (0.9 + Math.sin(time * 8.0) * 0.08),
    fovPunch
  };
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}
