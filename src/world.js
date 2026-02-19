import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Loads and normalizes a Marble-exported world model.
 * - Recenters around origin
 * - Rescales to a predictable size
 * - Enables mesh shadows
 */
export async function loadWorld(scene, options = {}) {
  const {
    worldUrl = "/world.glb",
    targetMaxDimension = 10,
    groundAtZero = true,
    onStatus = () => {}
  } = options;

  onStatus("Loading model...");
  const loader = new GLTFLoader();

  let gltf;
  try {
    gltf = await loader.loadAsync(worldUrl);
  } catch (error) {
    const originalMessage = error instanceof Error ? error.message : String(error);
    const likelyMissingFile =
      /404|not found|failed to fetch|networkerror/i.test(originalMessage);
    const likelyBadFile =
      /unexpected token|invalid|arraybuffer|not a valid/i.test(originalMessage);
    let message;
    if (likelyMissingFile) {
      message = `GLB missing: ${worldUrl}. Place the file in /public and restart.`;
    } else if (likelyBadFile) {
      message = `${worldUrl} is not a valid GLB (placeholder text?). Replace with a real Marble-exported .glb binary.`;
    } else {
      message = `Failed to load ${worldUrl}: ${originalMessage}`;
    }

    throw new Error(message);
  }

  const world = gltf.scene ?? gltf.scenes?.[0];
  if (!world) {
    throw new Error("GLB loaded, but it did not contain a scene.");
  }

  world.name = "WorldRoot";
  enableWorldShadows(world);

  const sourceBox = new THREE.Box3().setFromObject(world);
  if (sourceBox.isEmpty()) {
    throw new Error(`Loaded world appears empty. Check that ${worldUrl} contains visible meshes.`);
  }

  const size = sourceBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const scale = targetMaxDimension / maxDim;
  world.scale.setScalar(scale);

  const scaledBox = new THREE.Box3().setFromObject(world);
  const center = scaledBox.getCenter(new THREE.Vector3());
  world.position.sub(center);

  if (groundAtZero) {
    const groundedBox = new THREE.Box3().setFromObject(world);
    world.position.y -= groundedBox.min.y;
  }

  scene.add(world);
  onStatus("World loaded");

  return { world, box: new THREE.Box3().setFromObject(world), scale };
}

function enableWorldShadows(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;

    obj.castShadow = true;
    obj.receiveShadow = true;

    if (obj.geometry && !obj.geometry.attributes.normal) {
      obj.geometry.computeVertexNormals();
    }
  });
}
