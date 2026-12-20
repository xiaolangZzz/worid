import * as THREE from "three";
import { seedMeadow } from "./meadow.js";
import { createWorld } from "./world.js";
import { readObjectDetails } from "./object-details.js";
import { createComponentRuntime } from "./components/runtime.js";
import { watchComponentManifest } from "./components/live-loader.js";
import { createCommandPanel } from "./command-panel.js";
import { createMagicEffects } from "./magic-effects.js";
import { createNavigation } from "./navigation.js";
import { createWorldAudio } from "./world-audio.js";
import { watchWorldPositions } from "./world-positions.js";
import { bindFloatingViewer } from "./floating-viewer.js";

const viewer = document.getElementById("viewer");
const canvas = document.getElementById("world-view");
const fullscreenButton = document.getElementById("fullscreen");
const fullscreenLabel = document.getElementById("fullscreen-label");
const controlsGuide = document.getElementById("controls-guide");
const status = document.getElementById("status");
const rad = Math.PI / 180;
const fullTurn = Math.PI * 2;
const homePitch = -2.2 * rad;
const defaultOrbitPitch = -36 * rad;

let statusTimer;
function showStatus(message, timeout = 0) {
  clearTimeout(statusTimer);
  status.textContent = message;
  status.hidden = !message;
  if (timeout) statusTimer = setTimeout(() => showStatus(""), timeout);
}

async function toggleFullscreen() {
  if (fullscreenButton.hidden) return;
  try {
    if (document.fullscreenElement === viewer) {
      await document.exitFullscreen();
    } else {
      await viewer.requestFullscreen();
    }
  } catch {
    showStatus("当前浏览器窗口无法切换全屏。", 3500);
  }
}

document.getElementById("close-controls-guide").addEventListener("click", () => {
  controlsGuide.hidden = true;
  canvas.focus({ preventScroll: true });
});

fullscreenButton.addEventListener("click", toggleFullscreen);
document.addEventListener("fullscreenchange", () => {
  const fullscreen = document.fullscreenElement === viewer;
  fullscreenButton.setAttribute("aria-pressed", String(fullscreen));
  fullscreenLabel.textContent = fullscreen ? "退出全屏" : "全屏";
});

function startWorld() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, .08, 395);
  camera.position.set(0, 1.68, 0);
  camera.rotation.order = "YXZ";

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(0x9ec9e9);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  let frame;
  let frameWindow = window;
  let windowEvents;
  let resizeObserver;
  let previousFrame;
  let shadowTime = -Infinity;
  let contextLost = false;
  let yaw = 0;
  let pitch = homePitch;
  let firstPersonPitch = homePitch;
  let orbitPitch = defaultOrbitPitch;
  let thirdPerson = false;
  let drag;
  let revision = 0;
  let commands;
  let positions;

  function draw() {
    if (contextLost || frame !== undefined) return;
    frame = frameWindow.requestAnimationFrame(() => {
      frame = undefined;
      if (contextLost) return;
      const now = performance.now();
      const deltaTime = previousFrame === undefined ? 0 : (now - previousFrame) / 1000;
      previousFrame = now;
      runtime.update(deltaTime);
      navigation.update(deltaTime, yaw, pitch, thirdPerson);
      audio.update(now);
      effects.update(deltaTime, now);
      commands.refreshSelection(now);
      if (now - shadowTime >= 50) {
        renderer.shadowMap.needsUpdate = true;
        shadowTime = now;
      }
      renderer.render(scene, camera);
      if (canvas.dataset.ready === undefined) canvas.dataset.ready = "";
      draw();
    });
  }

  function invalidate(...instanceIds) {
    revision++;
    commands?.updateComponentCache(instanceIds);
    renderer.shadowMap.needsUpdate = true;
    draw();
  }
  const world = createWorld(scene, invalidate);
  const runtime = createComponentRuntime(world);
  const effects = createMagicEffects({ camera, scene, canvas, world });
  seedMeadow(scene, world, runtime);
  const navigation = createNavigation(camera, world, {
    onMove: (id, object, followsTerrain) => positions?.mark(id, object, followsTerrain),
    onMotion: (id) => runtime.holdModelMotion(id),
    onDetach: () => setPerspective(false),
  });
  const audio = createWorldAudio(camera, world, viewer);
  revision = 0;
  const initialManifest = watchComponentManifest(runtime, (id, message) => {
    showStatus(id === null ? `组件清单读取失败 · ${message}` : `组件 ${id} 加载失败 · ${message}`, 6000);
  });
  commands = createCommandPanel({
    canvas, camera, scene, world, runtime, revision: () => revision, invalidate, initialManifest, showStatus, effects,
    onPositionOverride(id) {
      positions?.forget(id);
      navigation.stopObject(id);
    },
  });
  positions = watchWorldPositions({
    world, camera, worldChanges: commands.worldChanges, updateCache: commands.updateComponentCache,
    onRemoteMove(id) {
      navigation.stopObject(id);
      runtime.holdModelMotion(id, 850);
    },
    onError: (message) => showStatus(message, 4000),
  });
  function resize() {
    const width = viewer.clientWidth;
    const height = viewer.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(frameWindow.devicePixelRatio || 1, 1.75, 3840 / width, 2160 / height);
    camera.aspect = width / height;
    const portraitFov = 2 * Math.atan(Math.tan(27 * rad) / camera.aspect) / rad;
    camera.fov = Math.min(100, Math.max(58, portraitFov));
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(width, height, pixelRatio);
    draw();
  }

  function look(nextYaw, nextPitch) {
    yaw = ((nextYaw % fullTurn) + fullTurn) % fullTurn;
    if (thirdPerson) {
      pitch = orbitPitch = THREE.MathUtils.clamp(nextPitch, -75 * rad, -15 * rad);
    } else {
      pitch = firstPersonPitch = THREE.MathUtils.clamp(nextPitch, -89.5 * rad, 89.5 * rad);
    }
    camera.rotation.set(pitch, -yaw, 0);
    draw();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (drag || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
    drag.moved = true;
    canvas.classList.add("dragging");
    const speed = camera.fov * rad / Math.max(280, canvas.clientHeight);
    look(yaw + (drag.x - event.clientX) * speed, pitch + (event.clientY - drag.y) * speed);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(eventName, (event) => {
      if (drag?.id !== event.pointerId) return;
      if (eventName === "pointerup" && !drag.moved) commands.select(event);
      drag = undefined;
      canvas.classList.remove("dragging");
    });
  }

  canvas.addEventListener("dblclick", (event) => {
    const id = commands.select(event);
    if (id && navigation.possess(id)) commands.clearSelection();
  });

  function setPerspective(enabled) {
    thirdPerson = enabled;
    look(yaw, enabled ? orbitPitch : firstPersonPitch);
  }

  function handlePerspectiveKey(event) {
    if ((event.code !== "KeyQ" && event.key.toLowerCase() !== "q") || !navigation.isPossessing()
        || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    event.preventDefault();
    setPerspective(!thirdPerson);
  }

  function setFrameWindow(nextWindow) {
    windowEvents?.abort();
    resizeObserver?.disconnect();
    if (frame !== undefined) frameWindow.cancelAnimationFrame(frame);
    frame = previousFrame = undefined;
    frameWindow = nextWindow;
    windowEvents = new AbortController();
    const options = { signal: windowEvents.signal };
    navigation.bindInput(nextWindow, options);
    nextWindow.addEventListener("keydown", handlePerspectiveKey, options);
    nextWindow.document.addEventListener("visibilitychange", () => { previousFrame = undefined; }, options);
    resizeObserver = new nextWindow.ResizeObserver(resize);
    resizeObserver.observe(viewer);
    resize();
  }

  function resetView() {
    navigation.reset();
    orbitPitch = defaultOrbitPitch;
    look(0, homePitch);
    canvas.focus({ preventScroll: true });
  }

  canvas.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = 6 * rad;
    switch (event.key) {
      case "ArrowLeft": look(yaw - step, pitch); break;
      case "ArrowRight": look(yaw + step, pitch); break;
      case "ArrowUp": look(yaw, pitch + step); break;
      case "ArrowDown": look(yaw, pitch - step); break;
      case "Home": resetView(); break;
      case "f":
      case "F": if (!event.repeat) toggleFullscreen(); break;
      default: return;
    }
    event.preventDefault();
  });

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    contextLost = true;
    delete canvas.dataset.ready;
    showStatus("三维渲染暂时中断，正在等待恢复。");
  });
  canvas.addEventListener("webglcontextrestored", () => {
    contextLost = false;
    previousFrame = undefined;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    showStatus("");
    resize();
  });

  setFrameWindow(window);
  bindFloatingViewer({ viewer, canvas, fullscreenButton, onWindowChange: setFrameWindow, showStatus });
  look(0, homePitch);
  showStatus("");
  return { world, runtime };
}

export let world;
export let runtime;

export function getObjectDetails(instanceId) {
  return world ? readObjectDetails(world, runtime, instanceId) : null;
}

try {
  ({ world, runtime } = startWorld());
} catch (error) {
  console.error(error);
  showStatus("无法启动三维场景。请检查 WebGL 2 支持和静态文件是否完整。");
}
