import * as THREE from "three";

export function applyTransform(object, { position, rotation, scale, rotationY } = {}) {
  if (position) object.position.fromArray(position);
  if (rotation) object.rotation.set(...rotation);
  if (rotationY !== undefined) object.rotation.y = rotationY;
  if (Array.isArray(scale)) object.scale.fromArray(scale);
  else if (scale !== undefined) object.scale.setScalar(scale);
}

export function createWorld(scene, onChange) {
  const objects = new THREE.Group();
  objects.name = "World objects";
  scene.add(objects);
  const byId = new Map();

  function get(id) {
    return byId.get(id)?.object;
  }

  function add(id, object, onRemove) {
    if (!id || byId.has(id)) throw new Error(`场景中已有该 ID 或 ID 无效：${id}`);
    if (!object?.isObject3D || object.parent) throw new Error("需要一个独立的 Three.js Object3D");
    object.name ||= id;
    objects.add(object);
    byId.set(id, { object, onRemove });
    onChange(id);
    return object;
  }

  function update(id, transform) {
    const object = get(id);
    if (!object) throw new Error(`找不到场景对象：${id}`);
    applyTransform(object, transform);
    onChange(id);
    return object;
  }

  function remove(id) {
    const entry = byId.get(id);
    if (!entry) return undefined;
    const { object, onRemove } = entry;
    objects.remove(object);
    byId.delete(id);
    try {
      onRemove?.();
    } finally {
      onChange(id);
    }
    return object;
  }

  async function loadGLB(id, url, { position = [0, 0, 0], rotationY = 0, scale = 1 } = {}) {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const { scene: model } = await new GLTFLoader().loadAsync(url);
    model.position.set(...position);
    model.rotation.y = rotationY;
    model.scale.setScalar(scale);
    model.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    return add(id, model);
  }

  function entries() {
    return Array.from(byId, ([id, { object }]) => [id, object]);
  }

  return { get, add, update, remove, loadGLB, entries };
}
