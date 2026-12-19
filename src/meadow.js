import * as THREE from "three";
import { createCabin, createFence, createGrass, createPine, createRock } from "./models.js";
import { createPath, createRidge, createSky, createSun, createTerrain, groundHeight, randomGenerator } from "./landscape.js";
import sheepDefinition from "../assets/components/sheep.json" with { type: "json" };
import cloudDefinition from "../assets/components/cloud.json" with { type: "json" };

function lightScene(scene) {
  const ambient = new THREE.HemisphereLight(0xe3efff, 0xaab2a9, 2.14);
  const sunlight = new THREE.DirectionalLight(0xfff1dc, 2.04);
  sunlight.position.set(24, 36, 12);
  sunlight.target.position.set(1, 0, -8);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.left = -38;
  sunlight.shadow.camera.right = 38;
  sunlight.shadow.camera.top = 38;
  sunlight.shadow.camera.bottom = -38;
  sunlight.shadow.camera.near = .5;
  sunlight.shadow.camera.far = 105;
  sunlight.shadow.normalBias = .045;
  sunlight.shadow.bias = -.00015;
  scene.add(ambient, sunlight, sunlight.target);
}

export function seedMeadow(scene, world, runtime) {
  scene.name = "晴空牧野";
  lightScene(scene);
  scene.fog = new THREE.Fog(0xd6e5ed, 32, 164);
  const sky = createSky();
  const sun = createSun();
  sun.position.set(31, 36, -98);
  world.add("sky", sky);
  world.add("sun", sun);
  world.add("meadow", createTerrain());
  world.add("cabin-path", createPath());

  function place(id, model, x, z, scale = 1, rotationY = 0) {
    model.position.set(x, groundHeight(x, z), z);
    model.scale.setScalar(scale);
    model.rotation.y = rotationY;
    model.userData.grounded = true;
    model.userData.collision = /^(wood-cabin$|fence-|rock-)/.test(id);
    return world.add(id, model);
  }

  place("wood-cabin", createCabin(), -5.8, -14.4, 1, .24);

  const fences = [[-9.28, -12.82, .16], [-11.26, -14.60, Math.PI / 2],
    [-2.02, -13.83, .26], [-.44, -15.43, 1.68]];
  fences.forEach(([x, z, yaw], i) => place(`fence-${i + 1}`, createFence(), x, z, 1, yaw));

  const flock = [
    [1.97, -5.50, 1.05, -.38], [5.50, -7.38, .93, -1.14], [3.67, -11.3, .89, .68],
    [7.65, -12.75, 1.04, -1.57], [1.10, -13.4, .72, .3],
    [-12.2, -4.2, 1.05, 1.28], [-12.3, -.3, .92, 1.86], [-10.7, 3.8, .83, 2.03],
    [5.6, 11.5, 1.05, 2.77], [10.6, 12.1, .86, -2.3], [7.3, 16.3, .94, 2.8],
    [13.8, 3.8, .93, -1.8],
  ];
  const walkingSheep = new Set([0, 1, 3, 5, 8, 11]);
  flock.forEach(([x, z, scale, yaw], i) => {
    const walking = walkingSheep.has(i);
    const { object } = runtime.add(sheepDefinition, {
      id: `sheep-${i + 1}`,
      position: [x, groundHeight(x, z), z],
      rotation: [0, yaw, 0],
      scale,
      autoplay: walking,
      startTime: walking ? i * 1.33 + 1 : 0,
    });
    object.userData.grounded = true;
  });

  const trees = [
    [8.85, -13.2, 1.09], [11.95, -20.45, .84], [6.85, -20.6, .83],
    [14.4, -29.9, .99], [9.1, -28.9, .93], [2.8, -22.9, .80], [-1.8, -24, 1.03],
    [-10.2, -19.5, 1.10], [-12.55, -16.4, .90], [-20.7, -23.0, 1.03],
    [20.2, -3.4, 1.21], [14.1, 2.1, 1.04], [20.3, 6.4, .98], [23.5, 11, .74],
    [11.0, 20.1, 1.22], [5.1, 23.4, .88], [-.8, 17.6, .93], [-6.2, 16.9, 1.12],
    [-15.9, 10.2, 1.14], [-17.7, 3.7, .90], [-19.4, -4.0, 1.10], [-13.7, -5.8, .72],
    [-31.2, 4.0, 1.22], [-28.2, 18.2, 1.01], [23.2, -18.1, 1.12],
    [35.9, -38.4, 1.08], [42.3, -38.8, 1.27], [-24.5, -40.8, .91],
    [-31.2, -38.2, 1.06], [22.7, 27.2, 1.08], [26.1, 29.5, 1.01], [14, 42, 1.2],
    [-12, 36, .99], [-22, 40, 1.14],
  ];
  trees.forEach(([x, z, scale], i) => place(`pine-${i + 1}`, createPine(), x, z, scale, i * 1.47));

  const rocks = [[3.4, -2.75, .37], [6.2, -5.8, .49], [7.75, -15.98, 1.23],
    [9.92, -17.45, 1.7], [5.21, -17.27, .94], [-9.65, -7.7, .93], [-17.0, .85, 1.65],
    [18.3, 2.0, 2.1], [15, 6.5, 1.23], [-5.8, 8.5, .74], [0, 11.7, 1.73],
    [-17.3, 17.6, 2.0], [-11.2, 1.55, .47], [14.0, -26, 1.3]];
  rocks.forEach(([x, z, scale], i) => place(`rock-${i + 1}`, createRock(), x, z, scale, i * 1.13));

  const ridges = [
    [-53, -69, 33, 26], [-24, -82, 28, 24], [1, -96, 36, 24], [34, -83, 34, 29],
    [55, -68, 34, 30], [46, -59, 23, 18], [72, -26, 35, 25], [83, 30, 42, 35],
    [30, 79, 39, 30], [-20, 87, 35, 27], [-64, 60, 33, 31], [-80, 17, 39, 27],
    [-75, -42, 31, 30], [-39, -52, 17, 14], [22, -57, 22, 15],
  ];
  ridges.forEach(([x, z, radius, height], i) => {
    const ridge = createRidge(radius, height, 197 + i * 337);
    ridge.position.set(x, -1.2, z);
    ridge.rotation.y = i * 1.85;
    world.add(`ridge-${i + 1}`, ridge);
  });

  const clouds = [
    [-28, 20, -52, 1.24], [1, 17, -78, .92], [39, 26, -72, 1.12], [19, 32, -47, 1.00],
    [67, 22, -15, 1.15], [54, 27, 35, 1.18], [19, 22, 68, 1.00], [-34, 28, 68, 1.36],
    [-73, 23, 11, 1.23], [-53, 32, -29, 1], [-5, 37, -37, 1.06],
  ];
  clouds.forEach(([x, y, z, scale], i) => {
    runtime.add(cloudDefinition, {
      id: `cloud-${i + 1}`,
      position: [x, y, z],
      rotation: [0, Math.atan2(x, z) + i * .18, 0],
      scale,
      startTime: i * 3,
    });
  });

  const accents = [[1.43, -2.85, 1.12, 0xffe275], [-.74, -2.85, .96, 0xffefa2],
    [.88, -5.5, .96, 0xf5e8a3], [4.34, -4.56, .91, 0xe6adcf], [-4.27, -3.55, 1.0, 0xffe479],
    [-7.67, -7.10, 1.01, 0xffc1a0], [6.29, -3.65, .97, 0xffe275], [3.26, 4.9, 1.12, 0xffe479]];
  accents.forEach(([x, z, scale, color], i) => place(`wildflower-${i + 1}`, createGrass(color), x, z, scale, i * .7));

  const random = randomGenerator(1623);
  for (let i = 0; i < 60; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 4 + random() * 27;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (x < -.65 && x > -9 && z < 4 && z > -17) continue;
    place(`grass-${i + 1}`, createGrass(), x, z, .65 + random() * .8, angle * 1.7);
  }
}
