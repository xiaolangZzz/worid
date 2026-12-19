import * as THREE from "three";
import { createPrimitiveModel } from "./components/definition.js";
import sheepDefinition from "../assets/components/sheep.json" with { type: "json" };

const cube = new THREE.BoxGeometry(1, 1, 1);
const facet = new THREE.IcosahedronGeometry(1, 0);
const trunk = new THREE.CylinderGeometry(0.68, 1, 1, 7);
const cone = new THREE.ConeGeometry(1, 1, 8);
const canopy = new THREE.CylinderGeometry(0.28, 1, 1, 8, 1);
const materials = new Map();

function material(color) {
  if (!materials.has(color)) {
    materials.set(color, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  }
  return materials.get(color);
}

function part(parent, geometry, color, x, y, z, sx, sy, sz) {
  const mesh = new THREE.Mesh(geometry, material(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (parent, color, x, y, z, width, height, depth) =>
  part(parent, cube, color, x, y, z, width, height, depth);

export function createPine() {
  const tree = new THREE.Group();
  part(tree, trunk, 0x805139, 0, 1.32, 0, 0.29, 2.64, 0.29);
  const tiers = [
    [2.35, 2.0, 1.88, 0x3c602c],
    [3.15, 1.72, 1.7, 0x527d32],
    [3.97, 1.40, 1.6, 0x638b39],
    [4.72, 1.10, 1.48, 0x709741],
    [5.48, 0.76, 1.57, 0x82a449],
  ];
  tiers.forEach(([y, width, height, color], index) => {
    const bough = part(tree, index === tiers.length - 1 ? cone : canopy, color,
      Math.sin(index * 1.8) * .09, y, 0, width, height, width * 0.93);
    bough.rotation.y = index * .28;
  });
  return tree;
}

export function createSheep() {
  const sheep = new THREE.Group();
  const { object: gait } = createPrimitiveModel(sheepDefinition.model.root);
  sheep.add(gait);
  return sheep;
}

function gableGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-2.76, 0);
  shape.lineTo(2.76, 0);
  shape.lineTo(0, 1.62);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function addWindow(parent, x, y, z) {
  box(parent, 0x593f37, x, y, z, 1.11, 1.11, .15);
  box(parent, 0xeecb83, x, y, z + .09, .95, .96, .09);
  box(parent, 0x587b8b, x, y, z + .146, .76, .76, .03);
  box(parent, 0x89adac, x - .17, y + .165, z + .164, .29, .29, .014);
  box(parent, 0xeecb83, x, y, z + .178, .066, .82, .05);
  box(parent, 0xeecb83, x, y, z + .178, .82, .066, .05);
  box(parent, 0xf3ca8d, x, y - .50, z + .133, 1.15, .11, .32);
}

export function createCabin() {
  const house = new THREE.Group();
  house.userData.forward = "+z";
  box(house, 0x756a75, 0, .17, 0, 5.61, .44, 4.83);
  box(house, 0xa36a43, 0, 1.52, 0, 5.44, 2.63, 4.65);

  const logs = [0xa5603c, 0xb97547, 0xc28354, 0xb26b40];
  for (let row = 0; row < 11; row++) {
    const y = .41 + row * .224;
    const color = logs[row % logs.length];
    for (const side of [-1, 1]) {
      box(house, color, 0, y, side * 2.36, 5.63, .196, .23);
      box(house, color, side * 2.75, y, 0, .23, .196, 4.72);
    }
  }
  for (const x of [-2.77, 2.77]) {
    for (const z of [-2.38, 2.38]) {
      box(house, 0x70472f, x, 1.53, z, .23, 2.78, .25);
    }
  }

  const gable = gableGeometry();
  for (const side of [-1, 1]) {
    const end = part(house, gable, 0xa86843, 0, 2.78, side * 2.36, 1, 1, 1);
    end.rotation.y = side === 1 ? 0 : Math.PI;
    for (let row = 0; row < 5; row++) {
      box(house, logs[(row + 2) % logs.length], 0, 2.90 + row * .24, side * 2.37,
        4.85 - row * .82, .18, .10);
    }
  }

  const angle = Math.atan2(1.82, 3.22);
  for (const side of [-1, 1]) {
    const slope = new THREE.Group();
    slope.position.set(side * 1.61, 3.53, 0);
    slope.rotation.z = -side * angle;
    house.add(slope);
    box(slope, side === -1 ? 0x964331 : 0xb55036, 0, .01, 0, 3.73, .17, 5.68);
    for (let row = 0; row < 5; row++) {
      const x = side * (-1.48 + row * .73);
      box(slope, [0xbc563d, 0xb24b35, 0xc76042][row % 3], x, .119, 0, .71, .06, 5.48);
      box(slope, 0xa34a34, x + side * .35, .145, 0, .075, .085, 5.55);
    }
    for (const end of [-1, 1]) {
      box(slope, 0xecc071, 0, .02, end * 2.86, 3.83, .22, .13);
    }
  }
  box(house, 0x893c31, 0, 4.49, 0, .21, .18, 5.70);
  box(house, 0x847581, -1.59, 4.21, -.94, .62, 1.75, .63);
  box(house, 0x9b8b8e, -1.59, 5.13, -.94, .77, .18, .76);
  box(house, 0x5f535e, -1.59, 5.23, -.94, .40, .04, .40);

  box(house, 0x593b2b, .29, 1.31, 2.52, 1.21, 2.00, .22);
  for (let board = 0; board < 5; board++) {
    box(house, [0x9c603a, 0xa96d40][board % 2], -.07 + board * .18, 1.27, 2.65, .176, 1.78, .07);
  }
  box(house, 0xe0b177, .29, 2.32, 2.64, 1.41, .16, .25);
  box(house, 0x67452d, .29, .84, 2.71, .91, .12, .07);
  part(house, facet, 0xe9b559, .56, 1.27, 2.74, .067, .067, .048);
  box(house, 0xa38e83, .29, .12, 2.95, 1.63, .24, .94);
  box(house, 0xb1a092, .29, .25, 2.72, 1.46, .22, .54);
  addWindow(house, -1.45, 1.59, 2.50);
  addWindow(house, 1.78, 1.59, 2.50);

  const sideWindow = new THREE.Group();
  sideWindow.position.set(2.84, 0, .3);
  sideWindow.rotation.y = Math.PI / 2;
  addWindow(sideWindow, 0, 1.59, 0);
  house.add(sideWindow);
  return house;
}

export function createFence(span = 3.2) {
  const fence = new THREE.Group();
  for (const x of [-span / 2, 0, span / 2]) {
    box(fence, 0x80523a, x, .48, 0, .15, .96, .16);
    part(fence, cone, 0xcf9c64, x, 1.03, 0, .12, .21, .12).rotation.y = Math.PI / 8;
  }
  for (const y of [.35, .71]) box(fence, 0xa36c45, 0, y, .04, span, .115, .11);
  return fence;
}

export function createRock() {
  const rock = new THREE.Group();
  part(rock, facet, 0x828097, 0, .35, 0, .91, .66, .74).rotation.y = .48;
  part(rock, facet, 0xaaa1ac, .69, .13, .32, .43, .28, .38);
  return rock;
}

const bladeGeometry = new THREE.BufferGeometry();
bladeGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
  -.11, 0, 0, .08, 0, 0, -.22, .26, -.05,
  .08, 0, .02, -.06, 0, .02, .17, .36, .12,
  -.11, 0, -.015, .07, 0, .01, -.02, .45, -.11,
], 3));
bladeGeometry.computeVertexNormals();
const grassMaterial = new THREE.MeshLambertMaterial({
  color: 0x527c2c, flatShading: true, side: THREE.DoubleSide,
});

export function createGrass(flowerColor) {
  const tuft = new THREE.Group();
  const grass = new THREE.Mesh(bladeGeometry, grassMaterial);
  grass.receiveShadow = true;
  tuft.add(grass);
  if (flowerColor) {
    for (const [x, y, z] of [[-.12, .27, -.02], [.14, .35, .08], [-.02, .39, -.08]]) {
      box(tuft, 0x6b8733, x, y / 2, z, .016, y, .017).castShadow = false;
      part(tuft, facet, flowerColor, x, y, z, .071, .039, .071).castShadow = false;
      part(tuft, facet, 0xf1b745, x, y + .026, z, .028, .024, .029).castShadow = false;
    }
  }
  return tuft;
}
