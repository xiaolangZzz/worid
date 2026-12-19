import * as THREE from "three";
import { applyTransform } from "../world.js";
import { createAnimationExecutor } from "./animation.js";
import { createPrimitiveModel, validateDefinition, validateTransform } from "./definition.js";

function wholeModelNodes(root) {
  const ids = new Set([root.id]);
  let node = root;
  // A geometry-free wrapper with one child shares that child's full model.
  while (!node.geometry && node.children?.length === 1) {
    [node] = node.children;
    ids.add(node.id);
  }
  return ids;
}

export function createComponentRuntime(world) {
  const instances = new Map();

  function mount(definition, { id, animation, startTime = 0, autoplay = true, ...transform } = {}, replacing = false) {
    if (typeof id !== "string" || !id.trim() || (replacing ? !instances.has(id) : world.get(id))) {
      throw new Error(replacing ? `找不到组件实例：${id}` : `实例 ID 无效或已占用：${id}`);
    }
    validateTransform(transform);
    if (!Number.isFinite(startTime) || startTime < 0) throw new TypeError("startTime 需要是非负秒数");
    if (typeof autoplay !== "boolean") throw new TypeError("autoplay 需要是布尔值");

    const snapshot = structuredClone(definition);
    validateDefinition(snapshot);
    const clips = snapshot.animations ?? [];
    const clip = animation === undefined ? clips[0] : clips.find(({ name }) => name === animation);
    if (animation !== undefined && !clip) throw new Error(`找不到动画：${animation}`);

    const model = createPrimitiveModel(snapshot.model.root);
    const object = new THREE.Group();
    object.add(model.object);
    object.userData.collision = snapshot.collision ?? false;
    object.userData.sound = snapshot.sound;
    object.userData.forward = snapshot.forward;
    applyTransform(object, transform);
    const executor = createAnimationExecutor(clip, model.nodes, startTime, autoplay, wholeModelNodes(snapshot.model.root));
    const instance = { id, definition: snapshot, object, animation: executor?.state ?? null };

    if (replacing) world.remove(id);
    world.add(id, object, () => {
      instances.delete(id);
      if (executor) executor.state.playing = false;
      model.dispose();
    });
    instances.set(id, { instance, executor, motionUntil: 0 });
    return instance;
  }

  function add(definition, options) {
    return mount(definition, options);
  }

  function replace(definition, options) {
    return mount(definition, options, true);
  }

  function get(id) {
    return instances.get(id)?.instance;
  }

  function setTransform(id, transform) {
    const instance = get(id);
    if (!instance) throw new Error(`找不到组件实例：${id}`);
    validateTransform(transform);
    world.update(id, transform);
    return instance;
  }

  function remove(id) {
    const instance = get(id);
    if (instance) world.remove(id);
    return instance;
  }

  function holdModelMotion(id, duration = 100) {
    const record = instances.get(id);
    if (!record?.executor) return false;
    record.motionUntil = Math.max(record.motionUntil, performance.now() + duration);
    return record.executor.holdModelMotion();
  }

  function update(deltaTime) {
    if (!Number.isFinite(deltaTime) || deltaTime < 0) throw new TypeError("deltaTime 需要是非负秒数");
    const now = performance.now();
    for (const { executor, motionUntil } of instances.values()) executor?.update(deltaTime, now < motionUntil);
  }

  return { add, replace, get, setTransform, remove, update, holdModelMotion };
}
