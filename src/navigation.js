import * as THREE from "three";
import { terrainHeightAt } from "./landscape.js";

const eyeHeight = 1.68;
const speed = 4.5;
const jumpSpeed = 5.8;
const gravity = 16;
const contact = .001;
const movementKeys = new Map([["w", "KeyW"], ["a", "KeyA"], ["s", "KeyS"], ["d", "KeyD"], [" ", "Space"]]);
const movementCodes = new Set(movementKeys.values());
const forwardAxes = new Map([
  ["+x", [1, 0, 0]], ["-x", [-1, 0, 0]], ["+z", [0, 0, 1]], ["-z", [0, 0, -1]],
]);
const up = new THREE.Vector3(0, 1, 0);

function movementCode(event) {
  return movementCodes.has(event.code) ? event.code : movementKeys.get(event.key.toLowerCase());
}

function overlaps(a, b, axis) {
  return a.min[axis] < b.max[axis] - contact && a.max[axis] > b.min[axis] + contact;
}

function travel(box, colliders, axis, distance) {
  if (!distance) return 0;
  const crossAxes = axis === "x" ? ["y", "z"] : axis === "y" ? ["x", "z"] : ["x", "y"];
  for (const obstacle of colliders) {
    if (!crossAxes.every((other) => overlaps(box, obstacle, other))) continue;
    if (distance > 0 && box.max[axis] <= obstacle.min[axis] + contact) {
      distance = Math.min(distance, Math.max(0, obstacle.min[axis] - box.max[axis]));
    } else if (distance < 0 && box.min[axis] >= obstacle.max[axis] - contact) {
      distance = Math.max(distance, Math.min(0, obstacle.max[axis] - box.min[axis]));
    }
  }
  box.min[axis] += distance;
  box.max[axis] += distance;
  return distance;
}

export function createNavigation(camera, world, { onMove, onMotion, onDetach }) {
  const keys = new Set();
  const airborne = new Map();
  const center = new THREE.Vector3();
  const box = new THREE.Box3();
  const moved = new THREE.Vector3();
  const inversePosition = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const upInModel = new THREE.Vector3();
  const previousRotation = new THREE.Quaternion();
  const turnedBounds = new THREE.Box3();
  const orbitRotation = new THREE.Euler(0, 0, 0, "YXZ");
  const cameraRay = new THREE.Ray();
  const cameraSample = new THREE.Vector3();
  let attached;
  let jumpRequested = false;

  const ground = (x, z) => terrainHeightAt(world.get("meadow"), x, z);

  function clearKeys() {
    keys.clear();
    jumpRequested = false;
  }

  function handleKeydown(event) {
    const code = movementCode(event);
    if (!attached || !code || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || event.target.closest?.("input, textarea, select, [contenteditable]")
        || (code === "Space" && event.target.closest?.("button, a"))) return;
    event.preventDefault();
    keys.add(code);
    if (code === "Space" && !event.repeat) jumpRequested = true;
  }

  function bindInput(inputWindow, options) {
    clearKeys();
    inputWindow.addEventListener("keydown", handleKeydown, options);
    inputWindow.addEventListener("keyup", (event) => keys.delete(movementCode(event)), options);
    inputWindow.addEventListener("blur", clearKeys, options);
    inputWindow.document.addEventListener("focusin", clearKeys, options);
    inputWindow.document.addEventListener("visibilitychange", clearKeys, options);
  }

  function follow(object, thirdPerson, yaw, pitch, solids) {
    box.setFromObject(object);
    if (box.isEmpty()) return;
    box.getCenter(center);
    if (!thirdPerson) {
      camera.position.set(center.x, box.max.y + .55, center.z);
      return;
    }

    // Fit the target in the narrower axis of the viewport.
    const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const halfFov = Math.min(verticalHalfFov, Math.atan(Math.tan(verticalHalfFov) * camera.aspect));
    const radius = box.getSize(cameraSample).length() / 2;
    let distance = THREE.MathUtils.clamp(radius * 1.15 / Math.sin(halfFov), 3.5, camera.far * .45);
    cameraRay.origin.copy(center);
    cameraRay.direction.set(0, 0, 1).applyEuler(orbitRotation.set(pitch, -yaw, 0));
    for (const solid of solids) {
      if (solid.object !== object && cameraRay.intersectBox(solid.bounds, cameraSample)) {
        distance = Math.min(distance, cameraSample.distanceTo(center) - .25);
      }
    }
    for (let sample = .35; sample < distance; sample += .35) {
      cameraRay.at(sample, cameraSample);
      if (cameraSample.y < ground(cameraSample.x, cameraSample.z) + .22) {
        distance = sample - .35;
        break;
      }
    }
    cameraRay.at(Math.max(.25, distance), camera.position);
    camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + .22);
    camera.lookAt(center);
  }

  function possess(id) {
    const object = world.get(id);
    if (!object?.visible || box.setFromObject(object).isEmpty()) return false;
    if (attached?.object !== object) {
      attached = airborne.get(id) ?? { id, object, velocity: 0 };
    }
    return true;
  }

  function detach() {
    if (!attached) return;
    attached = undefined;
    clearKeys();
    onDetach();
  }

  function reset() {
    detach();
    camera.position.set(0, ground(0, 0) + eyeHeight, 0);
    clearKeys();
  }

  function faceMovement(object, colliders) {
    const forward = forwardAxes.get(object.userData.forward);
    if (!forward || Math.hypot(moved.x, moved.z) < 1e-6) return;
    heading.set(...forward).multiply(object.scale).applyQuaternion(object.quaternion);
    if (Math.hypot(heading.x, heading.z) < 1e-6) return;
    const angle = Math.atan2(heading.z * moved.x - heading.x * moved.z, heading.x * moved.x + heading.z * moved.z);
    if (Math.abs(angle) < 1e-6) return;
    previousRotation.copy(object.quaternion);
    object.rotateOnWorldAxis(up, angle);
    turnedBounds.setFromObject(object);
    turnedBounds.min.y = box.min.y;
    turnedBounds.max.y = box.max.y;
    const clipsObstacle = colliders.some((obstacle) =>
      ["x", "y", "z"].every((axis) => overlaps(turnedBounds, obstacle, axis)) &&
      !["x", "y", "z"].every((axis) => overlaps(box, obstacle, axis)));
    if (clipsObstacle) object.quaternion.copy(previousRotation);
    else box.copy(turnedBounds);
  }

  function step(body, dt, dx, dz, jump, solids) {
    const { object, id } = body;
    const position = object.position;
    const poseChanged = onMotion(id);
    if (poseChanged || !body.bounds || !body.scale.equals(object.scale) || !body.rotation.equals(object.quaternion)) {
      upInModel.copy(up).applyQuaternion(previousRotation.copy(object.quaternion).invert());
      const bounds = new THREE.Box3().setFromObject(object).translate(inversePosition.copy(position).negate());
      if (body.bounds && body.scale.equals(object.scale) && body.up.distanceToSquared(upInModel) < 1e-12) {
        // Yaw and part animation do not change the body's support height.
        bounds.min.y = body.bounds.min.y;
        bounds.max.y = body.bounds.max.y;
      }
      body.bounds = bounds;
      body.up = upInModel.clone();
      body.scale = object.scale.clone();
      body.rotation = object.quaternion.clone();
    }
    box.copy(body.bounds).translate(position);
    if (box.isEmpty()) return false;
    const colliders = solids.filter((solid) => solid.object !== object).map((solid) => solid.bounds);
    box.getCenter(center);
    if (body.hoverFloor === undefined) {
      const floor = ground(center.x, center.z);
      body.hoverFloor = !object.userData.grounded && box.min.y > floor + .25 ? box.min.y : null;
    }
    const { hoverFloor } = body;
    const floorAt = (x, z) => Math.max(ground(x, z), hoverFloor ?? -Infinity);
    const previousFloor = floorAt(center.x, center.z);
    const foot = box.min.y;
    const supported = foot <= previousFloor + contact || colliders.some((obstacle) =>
      Math.abs(foot - obstacle.max.y) <= contact && overlaps(box, obstacle, "x") && overlaps(box, obstacle, "z"));
    if (jump && supported) body.velocity = jumpSpeed;
    moved.x = travel(box, colliders, "x", dx);
    moved.z = travel(box, colliders, "z", dz);
    const floor = floorAt(center.x + moved.x, center.z + moved.z);
    body.velocity -= gravity * dt;
    let dy = body.velocity * dt;
    if (floor > foot + dy) dy = floor - foot;
    if (supported && body.velocity <= 0 && foot <= previousFloor + contact && floor >= foot - .2) {
      dy = floor - foot;
    }
    moved.y = travel(box, colliders, "y", dy);
    const grounded = body.velocity <= 0 && (box.min.y <= floor + contact || moved.y > dy);
    if (grounded || moved.y < dy) body.velocity = 0;
    if (moved.lengthSq() > 1e-12) {
      position.add(moved);
      faceMovement(object, colliders);
      solids.find((solid) => solid.object === object)?.bounds.copy(box);
      onMove(id, object, hoverFloor === null);
    }
    return !grounded;
  }

  function update(deltaTime, yaw, pitch, thirdPerson) {
    if (attached && (world.get(attached.id) !== attached.object || !attached.object.visible)) {
      detach();
    }
    if (!attached && !airborne.size) return;
    const dt = Math.min(deltaTime, .05);
    const x = Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
    const z = Number(keys.has("KeyW")) - Number(keys.has("KeyS"));
    const distance = speed * dt / Math.max(1, Math.hypot(x, z));
    const dx = (x * Math.cos(yaw) + z * Math.sin(yaw)) * distance;
    const dz = (x * Math.sin(yaw) - z * Math.cos(yaw)) * distance;
    const moves = dt > 0 && (dx || dz || jumpRequested || airborne.size);
    const solids = moves || (attached && thirdPerson) ? world.entries()
      .filter(([, object]) => object.visible && object.userData.collision)
      .map(([, object]) => ({ object, bounds: new THREE.Box3().setFromObject(object) })) : [];
    if (moves) {
      for (const [id, body] of airborne) {
        if (body === attached) continue;
        if (world.get(id) !== body.object || !body.object.visible || !step(body, dt, 0, 0, false, solids)) {
          airborne.delete(id);
        }
      }
      if (attached && (dx || dz || jumpRequested || airborne.has(attached.id))) {
        if (step(attached, dt, dx, dz, jumpRequested, solids)) airborne.set(attached.id, attached);
        else airborne.delete(attached.id);
      }
      jumpRequested = false;
    }
    if (attached) follow(attached.object, thirdPerson, yaw, pitch, solids);
  }

  function stopObject(id) {
    airborne.delete(id);
    if (attached?.id === id) attached.velocity = 0;
  }

  return { bindInput, possess, isPossessing: () => Boolean(attached), reset, update, stopObject };
}
