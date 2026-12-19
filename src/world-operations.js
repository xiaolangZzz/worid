import { validateDefinition, validateTransform } from "./components/definition.js";
import { interpolateTerrainGrid } from "./landscape.js";

export const environmentIds = new Set(["meadow", "cabin-path", "sky"]);
const skyFields = ["horizon", "blue", "zenith"];

function requireValue(valid, message) {
  if (!valid) throw new Error(message);
}

function allowedKeys(operation, keys) {
  requireValue(Object.keys(operation).every((key) => key === "type" || keys.includes(key)),
    `${operation.type} 含有未知字段`);
}

function reshape(mesh, displacement) {
  const positions = mesh.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, positions.getY(i) + displacement(positions.getX(i), positions.getZ(i)));
  }
  positions.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}

export function createWorldOperations(scene, world, runtime, invalidate, onPositionOverride) {
  function updateTerrain({ center, radius, heightDelta }) {
    const [x, z] = center;
    const atVertex = (px, pz) => heightDelta * (Math.max(0, 1 - ((px - x) ** 2 + (pz - z) ** 2) / radius ** 2)) ** 2;
    const displacement = (px, pz) => interpolateTerrainGrid(px, pz, atVertex);
    reshape(world.get("meadow"), atVertex);
    reshape(world.get("cabin-path"), displacement);
    const changed = ["meadow", "cabin-path"];
    for (const [id, object] of world.entries()) {
      if (!object.userData.grounded) continue;
      const delta = displacement(object.position.x, object.position.z);
      if (!delta) continue;
      object.position.y += delta;
      changed.push(id);
    }
    invalidate(...changed);
  }

  function updateSky(operation) {
    const { uniforms } = world.get("sky").material;
    for (const field of skyFields) if (operation[field]) uniforms[field].value.set(operation[field]);
    if (operation.horizon) scene.fog?.color.set(operation.horizon);
    invalidate("sky");
  }

  function prepare(operations) {
    requireValue(Array.isArray(operations) && operations.length <= 20, "无效的世界操作列表");
    const existing = world.entries();
    const objectIds = new Set(existing.map(([id]) => id));
    const componentIds = new Set(existing.filter(([id]) => runtime.get(id)).map(([id]) => id));

    const actions = operations.map((operation) => {
      requireValue(operation && typeof operation === "object" && !Array.isArray(operation), "需要世界操作对象");
      const { instanceId, definition, objectId, transform, visible } = operation;
      switch (operation.type) {
        case "component.create":
          allowedKeys(operation, ["instanceId", "definition", "transform"]);
          requireValue(typeof instanceId === "string" && instanceId.trim() && !objectIds.has(instanceId), "组件实例 ID 无效或已占用");
          validateDefinition(definition);
          validateTransform(transform);
          objectIds.add(instanceId);
          componentIds.add(instanceId);
          return () => runtime.add(definition, { id: instanceId, ...transform });
        case "component.replace":
          allowedKeys(operation, ["instanceId", "definition"]);
          requireValue(componentIds.has(instanceId), "找不到要替换的组件");
          validateDefinition(definition);
          return () => {
            const { object } = runtime.get(instanceId);
            const replacement = runtime.replace(definition, {
              id: instanceId,
              position: object.position.toArray(),
              rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
              scale: object.scale.toArray(),
            }).object;
            replacement.visible = object.visible;
            replacement.userData.grounded = object.userData.grounded;
          };
        case "object.update":
          allowedKeys(operation, ["objectId", "transform", "visible"]);
          requireValue(objectIds.has(objectId) && !environmentIds.has(objectId), "找不到可编辑的物体");
          requireValue(transform !== undefined || visible !== undefined, "物体操作缺少变更");
          if (transform !== undefined) {
            validateTransform(transform);
            requireValue(Object.keys(transform).length > 0, "物体变换为空");
          }
          requireValue(visible === undefined || typeof visible === "boolean", "visible 需要布尔值");
          return () => {
            if (visible !== undefined) world.get(objectId).visible = visible;
            world.update(objectId, transform);
            if (transform?.position) onPositionOverride?.(objectId);
          };
        case "terrain.update": {
          allowedKeys(operation, ["center", "radius", "heightDelta"]);
          const { center, radius, heightDelta } = operation;
          requireValue(Array.isArray(center) && center.length === 2 && [...center].every(Number.isFinite)
            && Number.isFinite(radius) && radius >= 2.5 && radius <= 40
            && Number.isFinite(heightDelta) && Math.abs(heightDelta) <= 5, "地形操作参数无效");
          return () => updateTerrain(operation);
        }
        case "sky.update": {
          allowedKeys(operation, skyFields);
          const colors = skyFields.filter((field) => field in operation);
          requireValue(colors.length && colors.every((field) => typeof operation[field] === "string"
            && /^#[0-9a-f]{6}$/i.test(operation[field])), "天空颜色应使用 #RRGGBB");
          return () => updateSky(operation);
        }
        default:
          throw new Error(`不支持的世界操作：${String(operation.type)}`);
      }
    });
    return actions;
  }

  function apply(operations) {
    for (const action of prepare(operations)) action();
  }

  return { apply, validate: prepare };
}
