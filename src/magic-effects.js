import * as THREE from "three";

const gold = 0xffcf71;
const mint = 0x96ffe1;
const burstDuration = 760;
const burstPeak = 220;
const particleCount = 20;
const tokenFormat = new Intl.NumberFormat("en-US");

function makeWand() {
  const wand = new THREE.Group();
  function add(geometry, color, y, emissive = 0x000000) {
    const material = new THREE.MeshStandardMaterial({
      color, emissive, flatShading: true, depthTest: false, depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.renderOrder = 20;
    wand.add(mesh);
    return mesh;
  }

  add(new THREE.CylinderGeometry(.019, .038, .58, 7), 0x694636, .13);
  add(new THREE.CylinderGeometry(.048, .046, .18, 7), 0x333050, -.087);
  add(new THREE.CylinderGeometry(.052, .052, .026, 7), gold, -.181, 0x4d3006);
  add(new THREE.CylinderGeometry(.051, .051, .025, 7), gold, .007, 0x4d3006);
  add(new THREE.CylinderGeometry(.035, .025, .048, 7), gold, .415, 0x4d3006);
  const gem = add(new THREE.OctahedronGeometry(.067), mint, .485, 0x298b66);
  gem.scale.y = 1.32;
  return wand;
}

function makeParticles(count, color, size, foreground = false) {
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  const attribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", attribute);
  const material = new THREE.PointsMaterial({
    color, size, transparent: true, depthTest: !foreground, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  if (foreground) points.renderOrder = 21;
  return { points, attribute, material };
}

export function createMagicEffects({ camera, scene, canvas, world }) {
  const wand = makeWand();
  const trail = makeParticles(18, mint, .018, true);
  const flash = document.createElement("div");
  flash.className = "magic-sky-flash";
  flash.setAttribute("aria-hidden", "true");
  canvas.after(flash);
  scene.add(camera);
  camera.add(wand, trail.points);
  const sparks = Array.from({ length: trail.attribute.count }, () => new THREE.Vector3());
  const tip = new THREE.Vector3();
  const groundRay = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const bursts = [];
  let skyFlash;
  let castStarted;
  let swingPhase = 0;
  let trailIndex = 0;
  let trailElapsed = 0;
  let resetTrail = true;
  let tokenLabel;
  wand.visible = trail.points.visible = false;

  function startCasting() {
    castStarted = performance.now();
    swingPhase = 0;
    trailElapsed = 0;
    trailIndex = 0;
    resetTrail = true;
  }

  function stopCasting() {
    castStarted = undefined;
    wand.visible = trail.points.visible = false;
  }

  function showTokenUsage(total) {
    if (!Number.isSafeInteger(total) || total < 0) return;
    tokenLabel?.remove();
    const label = document.createElement("span");
    label.className = "magic-token-usage";
    label.setAttribute("role", "status");
    label.textContent = `${total > 0 ? "-" : ""}${tokenFormat.format(total)} tokens`;
    tokenLabel = label;
    const remove = () => {
      label.remove();
      if (tokenLabel === label) tokenLabel = undefined;
    };
    const timer = setTimeout(remove, 9600);
    label.addEventListener("animationend", () => {
      clearTimeout(timer);
      remove();
    }, { once: true });
    canvas.after(label);
  }

  function updateWand(delta, now) {
    if (castStarted === undefined) return;
    const energy = 1 - Math.exp(-Math.max(0, now - castStarted) / 8500);
    swingPhase += delta * (3.2 + energy * 7.2);
    const swing = Math.sin(swingPhase);
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.55;
    wand.position.set(Math.min(.48, halfHeight * camera.aspect * .56) + swing * (.04 + .07 * energy),
      -halfHeight * .50 + Math.cos(swingPhase * 2) * .027, -1.55);
    wand.rotation.set(.24 + Math.cos(swingPhase) * .28, swing * .34, -.30 + swing * (.36 + energy * .55));
    wand.updateMatrix();
    tip.set(0, .49, 0).applyMatrix4(wand.matrix);
    if (resetTrail) {
      for (const point of sparks) point.copy(tip);
      resetTrail = false;
    }
    trailElapsed += delta;
    if (trailElapsed >= .022) {
      sparks[trailIndex].copy(tip);
      trailIndex = (trailIndex + 1) % sparks.length;
      trailElapsed %= .022;
    }
    for (let index = 0; index < sparks.length; index++) {
      const age = (trailIndex - index + sparks.length - 1) % sparks.length;
      const point = sparks[index];
      trail.attribute.setXYZ(index, point.x + Math.sin(index * 12.4) * age * .002,
        point.y - age * .0025, point.z + Math.cos(index * 7.2) * age * .002);
    }
    trail.attribute.needsUpdate = true;
    trail.material.opacity = .58 + energy * .28;
    trail.material.size = .014 + energy * .016;
    wand.visible = trail.points.visible = true;
  }

  function burstAt(position, terrainRadius) {
    const terrain = terrainRadius !== undefined;
    const group = new THREE.Group();
    const particles = makeParticles(particleCount, terrain ? mint : gold, terrain ? .16 : .105);
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: terrain ? mint : gold, transparent: true, opacity: 0, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.86, 1, 20), ringMaterial);
    if (terrain) ring.rotation.x = -Math.PI / 2;
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(.39), new THREE.MeshBasicMaterial({
      color: 0xfff6c9, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    group.position.copy(position);
    group.add(ring, particles.points, core);
    scene.add(group);
    const directions = Array.from({ length: particleCount }, (_, index) => {
      const angle = index / particleCount * Math.PI * 2;
      const radius = .75 + Math.random() * .8;
      return new THREE.Vector3(Math.cos(angle) * radius, .25 + Math.random() * 1.35, Math.sin(angle) * radius);
    });
    bursts.push({ group, particles, ring, core, directions, terrainRadius, started: performance.now() });
  }

  function play(operations, apply) {
    const targets = new Map();
    const positions = new Map();
    let flashesSky = false;
    function addTarget(position, radius) {
      const key = position.toArray().map(value => value.toFixed(2)).join(",");
      targets.set(key, { position, radius });
    }
    for (const operation of operations) {
      if (operation.type === "sky.update") {
        const uniforms = world.get("sky").material.uniforms;
        if (["horizon", "blue", "zenith"].some(key => operation[key]
          && operation[key].toLowerCase() !== `#${uniforms[key].value.getHexString()}`)) {
          flashesSky = true;
        }
        continue;
      }
      if (operation.type === "terrain.update") {
        if (operation.heightDelta === 0) continue;
        const [x, z] = operation.center;
        const meadow = world.get("meadow");
        groundRay.set(new THREE.Vector3(x, 100, z), down);
        const height = groundRay.intersectObject(meadow)[0]?.point.y ?? 0;
        addTarget(new THREE.Vector3(x, height + .12, z), operation.radius);
        continue;
      }
      const id = operation.instanceId ?? operation.objectId;
      const existing = world.get(id);
      const origin = positions.get(id) ?? existing?.position;
      const destination = operation.transform?.position;
      if (operation.type === "object.update" && existing && !positions.has(id)) {
        const { rotation, scale } = operation.transform ?? {};
        const nextScale = typeof scale === "number" ? [scale, scale, scale] : scale;
        const differs = (next, current) => next?.some((value, index) => value !== current[index]);
        if (!differs(destination, existing.position.toArray())
          && !differs(rotation, existing.rotation.toArray())
          && !differs(nextScale, existing.scale.toArray())
          && (operation.visible === undefined || operation.visible === existing.visible)) continue;
      }
      if (origin) addTarget(origin.clone().add(new THREE.Vector3(0, .55, 0)));
      if (destination || operation.type === "component.create") {
        const target = new THREE.Vector3().fromArray(destination ?? [0, 0, 0]);
        positions.set(id, target);
        addTarget(target.clone().add(new THREE.Vector3(0, .55, 0)));
      }
    }
    for (const { position, radius } of targets.values()) burstAt(position, radius);
    if (flashesSky) skyFlash = performance.now();
    if (!targets.size && !flashesSky) return apply();
    return new Promise(resolve => setTimeout(resolve, burstPeak)).then(apply);
  }

  function update(delta, now) {
    updateWand(Math.min(delta, .06), now);
    if (skyFlash !== undefined) {
      const age = Math.max(0, now - skyFlash);
      const intensity = age < burstPeak ? age / burstPeak : 1 - (age - burstPeak) / 460;
      flash.style.opacity = String(.3 * Math.max(0, intensity));
      if (intensity <= 0 && age >= burstPeak) skyFlash = undefined;
    }
    for (let index = bursts.length - 1; index >= 0; index--) {
      const { group, particles, ring, core, directions, terrainRadius, started } = bursts[index];
      const age = Math.max(0, now - started);
      if (age >= burstDuration) {
        group.removeFromParent();
        for (const object of group.children) {
          object.geometry.dispose();
          object.material.dispose();
        }
        bursts.splice(index, 1);
        continue;
      }
      const progress = age / burstDuration;
      const intensity = age < burstPeak ? age / burstPeak : (1 - progress) / (1 - burstPeak / burstDuration);
      const spread = 1 - (1 - progress) ** 3;
      if (terrainRadius === undefined) ring.quaternion.copy(camera.quaternion);
      ring.scale.setScalar(.12 + spread * (terrainRadius ?? 1.35));
      ring.material.opacity = intensity * .68;
      core.scale.setScalar(.15 + intensity * 2.25);
      core.material.opacity = intensity ** 3 * .95;
      particles.material.opacity = intensity;
      const particleSpread = spread * (terrainRadius === undefined ? 1 : Math.min(terrainRadius / 2, 5));
      for (let particle = 0; particle < directions.length; particle++) {
        const { x, y, z } = directions[particle];
        particles.attribute.setXYZ(particle, x * particleSpread, y * spread - progress ** 2 * .55, z * particleSpread);
      }
      particles.attribute.needsUpdate = true;
    }
  }

  return { startCasting, stopCasting, showTokenUsage, play, update };
}
