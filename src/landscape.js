import * as THREE from "three";

const extent = 200;
const step = 2.5;
const cabinX = -5.8;
const cabinZ = -14.4;
const hills = [
  [-31, -51, 8, 21], [42, -44, 11, 26], [-53, -3, 7, 25],
  [30, 24, 7, 18], [-24, 39, 5, 20], [4, -77, 7, 28],
  [66, 22, 14, 28], [-73, 41, 8, 28],
];

function terrainShape(x, z) {
  const distance = Math.hypot(x, z);
  const ripple = Math.min(1, distance / 20);
  let y = ripple * (Math.sin(x * .21 + z * .09) * .59 + Math.sin(x * .11 - z * .25) * .31);
  for (const [hx, hz, height, width] of hills) {
    y += height * Math.exp(-2.5 * ((x - hx) ** 2 + (z - hz) ** 2) / width ** 2);
  }
  const cabinBlend = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - cabinX, z - cabinZ), 4.2, 8.5);
  return THREE.MathUtils.lerp(y, .16, cabinBlend);
}

const originHeight = terrainShape(0, 0);
const gridHeight = (x, z) => terrainShape(x, z) - originHeight;

export function groundHeight(x, z) {
  return interpolateTerrainGrid(x, z, gridHeight);
}

export function terrainHeightAt(terrain, x, z) {
  const cells = 2 * extent / step;
  const column = THREE.MathUtils.clamp(Math.floor((x + extent) / step), 0, cells - 1);
  const row = THREE.MathUtils.clamp(Math.floor((z + extent) / step), 0, cells - 1);
  const u = THREE.MathUtils.clamp((x + extent) / step - column, 0, 1);
  const v = THREE.MathUtils.clamp((z + extent) / step - row, 0, 1);
  const positions = terrain.geometry.attributes.position;
  const i = (column * cells + row) * 6;
  const b = positions.getY(i + 2);
  const c = positions.getY(i + 1);
  if (u + v <= 1) return positions.getY(i) * (1 - u - v) + b * u + c * v;
  return positions.getY(i + 5) * (u + v - 1) + b * (1 - v) + c * (1 - u);
}

export function interpolateTerrainGrid(x, z, heightAtVertex) {
  // Match the two triangles rendered in each terrain cell.
  const left = Math.floor(x / step) * step;
  const near = Math.floor(z / step) * step;
  const u = (x - left) / step;
  const v = (z - near) / step;
  const right = heightAtVertex(left + step, near);
  const far = heightAtVertex(left, near + step);
  if (u + v <= 1) return heightAtVertex(left, near) * (1 - u - v) + u * right + v * far;
  return heightAtVertex(left + step, near + step) * (u + v - 1) + (1 - v) * right + (1 - u) * far;
}

export function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function paletteMesh(positions, colors) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ flatShading: true, vertexColors: true }));
}

function triangle(positions, colors, a, b, c, color) {
  positions.push(...a, ...b, ...c);
  for (let vertex = 0; vertex < 3; vertex++) colors.push(color.r, color.g, color.b);
}

export function createTerrain() {
  const positions = [];
  const colors = [];
  const random = randomGenerator(89);
  const palette = [0x7eaa43, 0x85ae46, 0x8ab347, 0x91b745, 0x9fbc51].map((value) => new THREE.Color(value));
  for (let x = -extent; x < extent; x += step) {
    for (let z = -extent; z < extent; z += step) {
      const a = [x, gridHeight(x, z), z];
      const b = [x + step, gridHeight(x + step, z), z];
      const c = [x, gridHeight(x, z + step), z + step];
      const d = [x + step, gridHeight(x + step, z + step), z + step];
      const tint = 1.5 + (Math.sin(x * .13 + z * .10) + 1) * .54;
      triangle(positions, colors, a, c, b, palette[Math.floor(tint + random() * 1.8)]);
      triangle(positions, colors, b, c, d, palette[Math.floor(tint + random() * 1.8)]);
    }
  }
  const terrain = paletteMesh(positions, colors);
  terrain.receiveShadow = true;
  return terrain;
}

export function createPath() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-10.2, 0, 16), new THREE.Vector3(-7.1, 0, 11.9),
    new THREE.Vector3(-3.30, 0, 3.7), new THREE.Vector3(-2.2, 0, -1),
    new THREE.Vector3(-2.65, 0, -4.2), new THREE.Vector3(-4.50, 0, -7.2),
    new THREE.Vector3(-5.20, 0, -10.2), new THREE.Vector3(-4.84, 0, -11.61),
  ]);
  const positions = [];
  const colors = [];
  const palette = [0xc99759, 0xce9d62, 0xd4a36a, 0xdaac72].map((color) => new THREE.Color(color));
  const random = randomGenerator(761);
  let previous;
  const segments = 64;
  function pathFace(a, b, c, color) {
    // Conform wide path faces to the underlying terrain triangles during edits.
    const subdivisions = 6;
    function sample(u, v) {
      const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v;
      const z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
      return [x, groundHeight(x, z) + .05, z];
    }
    for (let i = 0; i < subdivisions; i++) {
      for (let j = 0; j < subdivisions - i; j++) {
        const p = sample(i / subdivisions, j / subdivisions);
        const q = sample((i + 1) / subdivisions, j / subdivisions);
        const r = sample(i / subdivisions, (j + 1) / subdivisions);
        triangle(positions, colors, p, q, r, color);
        if (i + j + 1 < subdivisions) {
          triangle(positions, colors, q, sample((i + 1) / subdivisions, (j + 1) / subdivisions), r, color);
        }
      }
    }
  }
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const width = THREE.MathUtils.lerp(.04, 1.65, THREE.MathUtils.smoothstep(t, 0, .47))
      * THREE.MathUtils.lerp(1, .44, THREE.MathUtils.smoothstep(t, .54, 1));
    function edge(side) {
      const offset = side * width * (.91 + .17 * random());
      const x = center.x - tangent.z * offset;
      const z = center.z + tangent.x * offset;
      return [x, 0, z];
    }
    const row = [edge(-1), [center.x, 0, center.z], edge(1)];
    if (previous) {
      for (let section = 0; section < 2; section++) {
        const tint = 1 + Math.round(Math.sin(i * .4 + section * 1.5));
        pathFace(previous[section], previous[section + 1], row[section], palette[tint]);
        pathFace(row[section], previous[section + 1], row[section + 1], palette[tint + (i % 7 === 0 ? 1 : 0)]);
      }
    }
    previous = row;
  }
  const path = paletteMesh(positions, colors);
  path.receiveShadow = true;
  return path;
}

export function createRidge(radius, height, seed) {
  const random = randomGenerator(seed);
  const count = 9;
  const outline = Array.from({ length: count }, () => .74 + random() * .38);
  const palette = [0x817ca1, 0x9290ae, 0xa9a0be, 0xb9adc7, 0xc4b8cf].map((color) => new THREE.Color(color));
  const positions = [];
  const colors = [];
  const levels = [0, .24, .63];
  const rings = levels.map((level, layer) => {
    return outline.map((size, index) => {
      const angle = 2 * Math.PI * index / count + layer * .16;
      const spread = radius * (1 - level) * size;
      return [Math.cos(angle) * spread - layer * radius * .085,
        level * height * (.81 + random() * .36),
        Math.sin(angle) * spread * .71 + layer * radius * .045];
    });
  });
  const peak = [-radius * .27, height, radius * .10];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    for (let layer = 0; layer < rings.length - 1; layer++) {
      const low = rings[layer];
      const high = rings[layer + 1];
      const shade = Math.floor(random() * 3) + layer;
      triangle(positions, colors, low[i], high[i], low[next], palette[shade]);
      triangle(positions, colors, low[next], high[i], high[next], palette[Math.min(4, shade + 1)]);
    }
    triangle(positions, colors, rings[2][i], peak, rings[2][next], palette[2 + Math.floor(random() * 3)]);
  }
  return paletteMesh(positions, colors);
}

export function createSky() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(334, 20, 10), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      horizon: { value: new THREE.Color(0xd5e7ee) },
      blue: { value: new THREE.Color(0x69ade3) },
      zenith: { value: new THREE.Color(0x3b81c3) },
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 blue;
      uniform vec3 zenith;
      varying vec3 direction;
      void main() {
        float height = normalize(direction).y;
        vec3 color = mix(horizon, blue, smoothstep(-0.10, 0.31, height));
        color = mix(color, zenith, smoothstep(0.26, 0.94, height));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  }));
  sky.renderOrder = -10;
  return sky;
}

export function createSun() {
  const geometry = new THREE.IcosahedronGeometry(4.0, 1);
  const colors = [];
  const shades = [0xffe169, 0xffdb53, 0xffe984, 0xffed90].map((value) => new THREE.Color(value));
  const random = randomGenerator(143);
  for (let i = 0; i < geometry.attributes.position.count; i += 3) {
    const { r, g, b } = shades[Math.floor(random() * shades.length)];
    colors.push(r, g, b, r, g, b, r, g, b);
  }
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
}
