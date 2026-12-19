import * as THREE from "three";
import { describeObject, readSkyColors } from "./object-details.js";

const objectLimit = 256;

const rounded = (value) => Number(value.toFixed(2));
const point = ({ x, y, z }) => ({ x: rounded(x), y: rounded(y), z: rounded(z) });
const limits = (box) => box.isEmpty() ? null : { min: point(box.min), max: point(box.max) };

export function createSceneSnapshot({ scene, world, runtime, camera, selectedId, hitObjectId }) {
  const box = new THREE.Box3();
  const position = new THREE.Vector3();
  const center = new THREE.Vector3();
  camera.updateMatrixWorld();
  const viewProjection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(viewProjection, camera.coordinateSystem, camera.reversedDepth);
  const terrain = world.get("meadow");
  const sky = world.get("sky");

  const entries = world.entries().filter(([, object]) => object !== terrain && object !== sky);
  const candidates = entries.map(([id, object]) => {
    const descriptor = describeObject(id, object, runtime.get(id)?.definition);
    object.getWorldPosition(position);
    box.setFromObject(object);
    const bounds = limits(box);
    const inView = object.visible && (bounds ? frustum.intersectsBox(box) : frustum.containsPoint(position));
    if (bounds) box.getCenter(center);
    else center.copy(position);
    const distance = center.distanceToSquared(camera.position);
    center.applyMatrix4(camera.matrixWorldInverse);
    return {
      distance,
      priority: id === selectedId || id === hitObjectId ? 0 : inView ? 1 : 2,
      summary: {
        ...descriptor,
        position: point(position),
        bounds,
        relativeToCamera: { right: rounded(center.x), up: rounded(center.y), forward: rounded(-center.z) },
        inView,
      },
    };
  });
  candidates.sort((a, b) => a.priority - b.priority || a.distance - b.distance);
  return {
    name: scene.name,
    totalObjects: entries.length,
    objects: candidates.slice(0, objectLimit).map(({ summary }) => summary),
    terrain: { id: "meadow", bounds: limits(box.setFromObject(terrain)) },
    sky: {
      id: "sky",
      ...readSkyColors(sky),
    },
  };
}
