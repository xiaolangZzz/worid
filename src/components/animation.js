function keyframeValue(keys, time) {
  if (time <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [endTime, endValue] = keys[i];
    if (time > endTime) continue;
    const [startTime, startValue] = keys[i - 1];
    return startValue + (endValue - startValue) * (time - startTime) / (endTime - startTime);
  }
  return keys[keys.length - 1][1];
}

export function createAnimationExecutor(clip, nodes, startTime, autoplay, wholeModelNodes) {
  if (!clip) return undefined;

  const { name, loop, duration } = clip;
  const tracks = clip.tracks.map((track) => {
    const destination = nodes.get(track.target)[track.property];
    const { axis, phase = 0, amplitude, period, property, scope } = track;
    const base = destination[axis];
    const offset = track.offset ?? (property === "scale" ? 1 : 0);
    const sample = track.type === "sine"
      ? (time) => offset + amplitude * Math.sin(2 * Math.PI * time / period + phase)
      : (time) => keyframeValue(track.keys, time);
    const modelMotion = scope === "model" ||
      (scope === undefined && property !== "scale" && wholeModelNodes?.has(track.target));
    return {
      modelMotion,
      apply(time, weight) {
        const value = sample(time);
        destination[axis] = property === "scale" ? base * (1 + (value - 1) * weight) : base + value * weight;
      },
    };
  });

  const modelTracks = tracks.filter((track) => track.modelMotion);
  const resumeTime = .22;
  let modelWeight = 1;
  const state = { name, elapsed: 0, playing: autoplay };
  function apply(time) {
    state.elapsed = loop ? time % duration : Math.min(time, duration);
    for (const track of tracks) track.apply(state.elapsed, track.modelMotion ? modelWeight : 1);
    if (!loop && state.elapsed >= duration) state.playing = false;
  }
  apply(startTime);

  return {
    state,
    holdModelMotion() {
      if (!modelTracks.length || modelWeight === 0) return false;
      modelWeight = 0;
      for (const track of modelTracks) track.apply(state.elapsed, modelWeight);
      return true;
    },
    update(deltaTime, holdingModelMotion) {
      const previousWeight = modelWeight;
      if (!holdingModelMotion) modelWeight = Math.min(1, modelWeight + deltaTime / resumeTime);
      if (state.playing) apply(state.elapsed + deltaTime);
      else if (modelWeight !== previousWeight) {
        for (const track of modelTracks) track.apply(state.elapsed, modelWeight);
      }
    },
  };
}
