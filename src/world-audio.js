import * as THREE from "three";

const soundDirectory = new URL("../assets/sounds/", import.meta.url);

export function createWorldAudio(camera, world, viewer) {
  const buffers = new Map();
  const emitters = new Map();
  const location = new THREE.Vector3();
  let listener;
  let nextScan = 0;

  function unlock() {
    if (!window.AudioContext && !window.webkitAudioContext) return;
    if (!listener) {
      listener = new THREE.AudioListener();
      camera.add(listener);
    }
    if (listener.context.state !== "running") listener.context.resume().catch(() => {});
  }

  viewer.addEventListener("pointerup", unlock);
  viewer.addEventListener("keydown", unlock);

  function bufferFor(src) {
    let entry = buffers.get(src);
    if (!entry) {
      entry = {};
      buffers.set(src, entry);
      new THREE.AudioLoader().loadAsync(new URL(src, soundDirectory).href)
        .then((buffer) => { entry.buffer = buffer; })
        .catch(() => { setTimeout(() => buffers.delete(src), 30000); });
    }
    return entry.buffer;
  }

  function remove(id, { audio }) {
    if (audio.isPlaying) audio.stop();
    audio.disconnect();
    audio.gain.disconnect();
    audio.removeFromParent();
    emitters.delete(id);
  }

  function update(now) {
    if (listener?.context.state !== "running" || now < nextScan) return;
    nextScan = now + 200;
    const nearby = new Set();
    for (const [id, object] of world.entries()) {
      const config = object.userData.sound;
      if (!object.visible || !config || config.volume === 0) continue;
      const { src, volume = .6, range = 12, interval = 10 } = config;
      object.getWorldPosition(location);
      if (location.distanceToSquared(camera.position) >= range ** 2) continue;
      nearby.add(id);
      let emitter = emitters.get(id);
      if (emitter && emitter.audio.parent !== object) {
        remove(id, emitter);
        emitter = undefined;
      }
      if (!emitter) {
        const buffer = bufferFor(src);
        if (!buffer) continue;
        const audio = new THREE.PositionalAudio(listener);
        audio.setBuffer(buffer);
        audio.setDistanceModel("linear");
        audio.setRefDistance(1);
        audio.setMaxDistance(Math.max(1.01, range));
        audio.setVolume(volume);
        object.add(audio);
        emitter = { audio, nextPlay: now + Math.random() * 800 };
        emitters.set(id, emitter);
      }
      if (now >= emitter.nextPlay && !emitter.audio.isPlaying) {
        emitter.audio.play();
        emitter.nextPlay = now + interval * (1000 + Math.random() * 250);
      }
    }
    for (const [id, emitter] of emitters) if (!nearby.has(id)) remove(id, emitter);
  }

  return { update };
}
