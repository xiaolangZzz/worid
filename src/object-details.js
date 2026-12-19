import * as THREE from "three";
import { environmentIds } from "./world-operations.js";

const meadowObjects = new Map([
  ["wood-cabin", ["building", "木屋"]],
  ["cabin-path", ["path", "木屋小径"]],
  ["meadow", ["terrain", "地形"]],
  ["sky", ["sky", "天空"]],
  ["sun", ["sun", "太阳"]],
  ["fence", ["fence", "围栏"]],
  ["pine", ["tree", "松树"]],
  ["rock", ["rock", "岩石"]],
  ["ridge", ["mountain", "山脊"]],
  ["wildflower", ["flower", "野花"]],
  ["grass", ["grass", "草丛"]],
]);

const point = ({ x, y, z }) => ({ x, y, z });

export function describeObject(id, object, definition) {
  const numberedKind = /^(fence|pine|rock|ridge|wildflower|grass)-\d+$/.exec(id)?.[1];
  const label = meadowObjects.get(id) ?? meadowObjects.get(numberedKind);
  return {
    id,
    name: definition?.name ?? label?.[1] ?? object.name,
    kind: definition ? "component" : label?.[0] ?? "object",
    ...(definition ? { definitionId: definition.id } : {}),
    visible: object.visible,
    transformable: !environmentIds.has(id),
  };
}

export function readSkyColors(sky) {
  const { horizon, blue, zenith } = sky.material.uniforms;
  return {
    horizon: `#${horizon.value.getHexString()}`,
    blue: `#${blue.value.getHexString()}`,
    zenith: `#${zenith.value.getHexString()}`,
  };
}

export function readObjectDetails(world, runtime, instanceId) {
  const object = world.get(instanceId);
  if (!object) return null;

  const instance = runtime.get(instanceId);
  const descriptor = describeObject(instanceId, object, instance?.definition);
  const bounds = new THREE.Box3().setFromObject(object);
  return {
    ...descriptor,
    position: point(object.getWorldPosition(new THREE.Vector3())),
    rotation: { ...point(object.rotation), order: object.rotation.order },
    scale: point(object.scale),
    bounds: bounds.isEmpty() ? null : { min: point(bounds.min), max: point(bounds.max) },
    properties: {
      grounded: object.userData.grounded === true,
      collision: object.userData.collision === true,
      ...(object.userData.forward ? { forward: object.userData.forward } : {}),
      ...(object.userData.sound ? { sound: { ...object.userData.sound } } : {}),
      ...(descriptor.kind === "sky" ? readSkyColors(object) : {}),
    },
    definition: instance ? structuredClone(instance.definition) : null,
    animation: instance?.animation ? structuredClone(instance.animation) : null,
  };
}
