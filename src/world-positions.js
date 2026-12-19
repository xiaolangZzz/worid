import { terrainHeightAt } from "./landscape.js";

const url = new URL("../api/world/positions", import.meta.url);
const coordinates = ({ x, y, z }) => ({ x, y, z });

export function watchWorldPositions({ world, camera, worldChanges, updateCache, onRemoteMove, onError }) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const clientId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const dirty = new Map();
  const moved = new Set();
  const ground = (x, z) => terrainHeightAt(world.get("meadow"), x, z);
  let sequence = 0;
  let inFlight = false;
  let failures = 0;

  function mark(id, object, followsTerrain) {
    dirty.set(id, { object, followsTerrain });
    moved.add(id);
  }

  async function sync() {
    if (inFlight) return;
    if (moved.size) {
      updateCache(moved);
      moved.clear();
    }
    inFlight = true;
    const batchCount = worldChanges.batchCount();
    const pending = new Map();
    for (const [id, entry] of dirty) {
      if (world.get(id) !== entry.object) dirty.delete(id);
      else if (pending.size < 128) pending.set(id, entry);
    }
    const objects = Object.fromEntries(Array.from(pending, ([id, { object, followsTerrain }]) => {
      const position = coordinates(object.position);
      const heightAboveGround = followsTerrain ? position.y - ground(position.x, position.z) : null;
      return [id, { position, heightAboveGround }];
    }));
    const rotations = Object.fromEntries(Array.from(pending)
      .filter(([, { object }]) => object.userData.forward)
      .map(([id, { object }]) => [id, coordinates(object.rotation)]));

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId, sequence: ++sequence, batchCount, camera: coordinates(camera.position), objects, rotations,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const state = await response.json();
      failures = 0;
      if (state.accepted) {
        for (const [id, entry] of pending) if (dirty.get(id) === entry) dirty.delete(id);
      }
      if (state.batchCount > worldChanges.batchCount() || !worldChanges.ready()) {
        worldChanges.refresh().catch(() => {});
        return;
      }
      if (state.batchCount !== worldChanges.batchCount()) return;
      const changed = new Set();
      for (const [id, { position: { x, y, z }, heightAboveGround }] of Object.entries(state.objects)) {
        if (dirty.has(id)) continue;
        const object = world.get(id);
        if (!object) continue;
        const nextY = heightAboveGround === null ? y : ground(x, z) + heightAboveGround;
        if (object.position.x === x && Math.abs(object.position.y - nextY) < 1e-7 && object.position.z === z) continue;
        object.position.set(x, nextY, z);
        onRemoteMove(id);
        changed.add(id);
      }
      for (const [id, { x, y, z }] of Object.entries(state.rotations ?? {})) {
        if (dirty.has(id)) continue;
        const object = world.get(id);
        if (!object) continue;
        const rotation = object.rotation;
        if (rotation.x === x && rotation.y === y && rotation.z === z) continue;
        rotation.set(x, y, z);
        changed.add(id);
      }
      if (changed.size) updateCache(changed);
    } catch (error) {
      failures++;
      if (failures === 3) onError(`位置同步暂时中断（${error.message}）。`);
    } finally {
      inFlight = false;
    }
  }

  setInterval(sync, 500);
  sync();
  return { mark, forget: (id) => dirty.delete(id) };
}
