import * as THREE from "three";
import { applyTransform } from "../world.js";

const primitiveTypes = ["box", "icosahedron", "cylinder", "cone"];
const transformFields = ["position", "rotation", "scale"];
const axes = ["x", "y", "z"];
const colorPattern = /^#[0-9a-f]{6}$/i;
const soundFilename = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}\.(wav|mp3|ogg)$/;

function requireValue(valid, path, message) {
  if (!valid) throw new TypeError(`${path}：${message}`);
}

function fields(value, allowed, path) {
  requireValue(value && typeof value === "object" && !Array.isArray(value), path, "需要对象");
  for (const key of Object.keys(value)) {
    requireValue(allowed.includes(key), `${path}.${key}`, "协议不支持此字段");
  }
}

function identifier(value, path) {
  requireValue(typeof value === "string" && value.trim().length > 0, path, "需要非空字符串");
}

function finite(value, path) {
  requireValue(Number.isFinite(value), path, "需要有限数值");
}

function vector(value, path) {
  requireValue(Array.isArray(value) && value.length === 3 && [...value].every(Number.isFinite),
    path, "需要 3 个有限数值");
}

export function validateTransform(transform, path = "transform") {
  fields(transform, transformFields, path);
  for (const [key, value] of Object.entries(transform)) {
    if (key !== "scale" || !Number.isFinite(value)) vector(value, `${path}.${key}`);
  }
}

function validateNode(node, path, ids) {
  fields(node, ["id", "transform", "geometry", "material", "castShadow", "receiveShadow", "children"], path);
  identifier(node.id, `${path}.id`);
  requireValue(!ids.has(node.id), `${path}.id`, `部件 ID 重复：${node.id}`);
  ids.add(node.id);
  if (node.transform !== undefined) validateTransform(node.transform, `${path}.transform`);
  if (node.geometry !== undefined) {
    const geometryPath = `${path}.geometry`;
    fields(node.geometry, ["type", "detail"], geometryPath);
    requireValue(primitiveTypes.includes(node.geometry.type), `${geometryPath}.type`, "未知的基础几何体");
    if (node.geometry.detail !== undefined) {
      const detail = node.geometry.detail;
      requireValue(node.geometry.type === "icosahedron" && Number.isInteger(detail) && detail >= 0 && detail <= 2,
        `${geometryPath}.detail`, "icosahedron 的 detail 需要是 0、1 或 2");
    }
  }
  if (node.material !== undefined) {
    const materialPath = `${path}.material`;
    requireValue(node.geometry !== undefined, materialPath, "材质需要关联几何体");
    fields(node.material, ["color", "emissive", "emissiveIntensity"], materialPath);
    for (const key of ["color", "emissive"]) {
      const value = node.material[key];
      if (value !== undefined) {
        requireValue(typeof value === "string" && colorPattern.test(value), `${materialPath}.${key}`, "使用 #RRGGBB");
      }
    }
    if (node.material.emissiveIntensity !== undefined) {
      finite(node.material.emissiveIntensity, `${materialPath}.emissiveIntensity`);
    }
  }
  for (const key of ["castShadow", "receiveShadow"]) {
    if (node[key] !== undefined) requireValue(typeof node[key] === "boolean", `${path}.${key}`, "需要布尔值");
  }
  if (node.children !== undefined) {
    requireValue(Array.isArray(node.children), `${path}.children`, "需要数组");
    for (const [index, child] of node.children.entries()) {
      validateNode(child, `${path}.children[${index}]`, ids);
    }
  }
}

function validateTrack(track, path, ids, duration, channels) {
  const common = ["target", "property", "axis", "type", "scope"];
  fields(track, [...common, "amplitude", "period", "phase", "offset", "keys"], path);
  requireValue(ids.has(track.target), `${path}.target`, `找不到目标部件：${String(track.target)}`);
  requireValue(transformFields.includes(track.property), `${path}.property`, "未知的变换属性");
  requireValue(axes.includes(track.axis), `${path}.axis`, "需要 x、y 或 z");
  requireValue(track.scope === undefined || track.scope === "model" || track.scope === "part",
    `${path}.scope`, "需要 model 或 part");
  const channel = JSON.stringify([track.target, track.property, track.axis]);
  requireValue(!channels.has(channel), path, "同一个部件属性轴只能有一条轨道");
  channels.add(channel);

  if (track.type === "sine") {
    fields(track, [...common, "amplitude", "period", "phase", "offset"], path);
    finite(track.amplitude, `${path}.amplitude`);
    requireValue(Number.isFinite(track.period) && track.period > 0, `${path}.period`, "周期需要大于 0");
    for (const key of ["phase", "offset"]) {
      if (track[key] !== undefined) finite(track[key], `${path}.${key}`);
    }
    return;
  }

  requireValue(track.type === "keyframes", `${path}.type`, "需要 sine 或 keyframes");
  fields(track, [...common, "keys"], path);
  requireValue(Array.isArray(track.keys) && track.keys.length > 0, `${path}.keys`, "需要至少一个关键帧");
  let lastTime = -1;
  for (const [index, key] of track.keys.entries()) {
    const keyPath = `${path}.keys[${index}]`;
    requireValue(Array.isArray(key) && key.length === 2, keyPath, "需要 [时间, 数值]");
    const [time, value] = key;
    requireValue(Number.isFinite(time) && time >= 0 && time > lastTime && time <= duration,
      keyPath, "关键帧时间须在片段范围内并严格递增");
    finite(value, keyPath);
    lastTime = time;
  }
}

export function validateDefinition(definition) {
  fields(definition, ["version", "id", "name", "model", "animations", "collision", "sound", "forward"], "definition");
  requireValue(definition.version === 1, "definition.version", "当前协议版本为 1");
  identifier(definition.id, "definition.id");
  identifier(definition.name, "definition.name");
  const { model, animations = [], collision, sound, forward } = definition;
  if (forward !== undefined) {
    requireValue(["+x", "-x", "+z", "-z"].includes(forward), "definition.forward", "需要 +x、-x、+z 或 -z");
  }
  if (collision !== undefined) {
    requireValue(typeof collision === "boolean", "definition.collision", "需要布尔值");
  }
  if (sound !== undefined) {
    fields(sound, ["src", "volume", "range", "interval"], "definition.sound");
    requireValue(typeof sound.src === "string" && soundFilename.test(sound.src),
      "definition.sound.src", "需要 assets/sounds 目录中的音频文件名");
    for (const [key, min, max] of [["volume", 0, 1], ["range", 1, 100], ["interval", 1, 120]]) {
      const value = sound[key];
      requireValue(value === undefined || (Number.isFinite(value) && value >= min && value <= max),
        `definition.sound.${key}`, `需要 ${min} 到 ${max} 之间的数值`);
    }
  }
  fields(model, ["type", "root", "url"], "model");
  if (model.type === "glb") {
    fields(model, ["type", "url"], "model");
    identifier(model.url, "model.url");
    throw new TypeError("model.type：glb 已预留，组件运行器目前支持 primitives");
  }
  fields(model, ["type", "root"], "model");
  requireValue(model.type === "primitives", "model.type", "需要 primitives");
  const ids = new Set();
  validateNode(model.root, "model.root", ids);

  requireValue(Array.isArray(animations), "animations", "需要数组");
  const names = new Set();
  for (const [i, clip] of animations.entries()) {
    const path = `animations[${i}]`;
    fields(clip, ["name", "duration", "loop", "tracks"], path);
    identifier(clip.name, `${path}.name`);
    requireValue(!names.has(clip.name), `${path}.name`, "动画名称重复");
    names.add(clip.name);
    requireValue(Number.isFinite(clip.duration) && clip.duration > 0, `${path}.duration`, "时长需要大于 0");
    requireValue(typeof clip.loop === "boolean", `${path}.loop`, "需要布尔值");
    requireValue(Array.isArray(clip.tracks) && clip.tracks.length > 0, `${path}.tracks`, "需要至少一条轨道");
    const channels = new Set();
    for (const [j, track] of clip.tracks.entries()) {
      validateTrack(track, `${path}.tracks[${j}]`, ids, clip.duration, channels);
    }
  }
}

const geometryFactories = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  icosahedron: (detail) => new THREE.IcosahedronGeometry(1, detail),
  cylinder: () => new THREE.CylinderGeometry(1, 1, 1, 8),
  cone: () => new THREE.ConeGeometry(1, 1, 8),
};

export function createPrimitiveModel(root) {
  const nodes = new Map();
  const geometries = new Map();
  const materials = new Map();

  function build(node) {
    let object;
    if (node.geometry) {
      const { type, detail = 0 } = node.geometry;
      const geometryKey = `${type}:${detail}`;
      if (!geometries.has(geometryKey)) geometries.set(geometryKey, geometryFactories[type](detail));

      const { color = "#ffffff", emissive = "#000000", emissiveIntensity = 1 } = node.material ?? {};
      const materialKey = `${color}:${emissive}:${emissiveIntensity}`;
      if (!materials.has(materialKey)) {
        materials.set(materialKey, new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity, flatShading: true }));
      }
      object = new THREE.Mesh(geometries.get(geometryKey), materials.get(materialKey));
      object.castShadow = node.castShadow ?? true;
      object.receiveShadow = node.receiveShadow ?? true;
    } else {
      object = new THREE.Group();
    }
    object.name = node.id;
    applyTransform(object, node.transform);
    nodes.set(node.id, object);
    for (const child of node.children ?? []) object.add(build(child));
    return object;
  }

  function dispose() {
    for (const geometry of geometries.values()) geometry.dispose();
    for (const material of materials.values()) material.dispose();
    geometries.clear();
    materials.clear();
  }

  try {
    return { object: build(root), nodes, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
