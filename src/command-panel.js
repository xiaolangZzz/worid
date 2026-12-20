import * as THREE from "three";
import { createWorldOperations, environmentIds } from "./world-operations.js";
import { createSceneSnapshot } from "./scene-snapshot.js";
import { createComponentQueryConnection } from "./component-query.js";
import { readObjectDetails } from "./object-details.js";
import { watchWorldChanges } from "./world-changes.js";
import { createTargetIndicators } from "./target-indicators.js";
import { bindSpeechInput } from "./speech-input.js";

const point = ({ x, y, z }) => ({ x, y, z });

export function createCommandPanel({
  canvas, camera, scene, world, runtime, revision, invalidate, initialManifest, showStatus, effects, onPositionOverride,
}) {
  const form = document.getElementById("world-command-form");
  const input = document.getElementById("world-instruction");
  const feedback = document.getElementById("world-feedback");
  const operations = createWorldOperations(scene, world, runtime, invalidate, onPositionOverride);
  const componentQueries = createComponentQueryConnection(
    (id) => readObjectDetails(world, runtime, id), revision, operations.validate,
  );
  const worldChanges = watchWorldChanges(operations, initialManifest, effects.play, (message) => showStatus(message, 6000));
  const raycaster = new THREE.Raycaster();
  const indicators = createTargetIndicators(scene, camera, canvas);
  let focus;
  let selectedId;
  let busy = false;
  let feedbackTimer;

  function screenPosition(event) {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const x = event ? THREE.MathUtils.clamp(event.clientX - rect.left, 0, width) : width / 2;
    const y = event ? THREE.MathUtils.clamp(event.clientY - rect.top, 0, height) : height / 2;
    return {
      x, y, viewportWidth: Math.round(width), viewportHeight: Math.round(height),
      ndcX: x / width * 2 - 1, ndcY: 1 - y / height * 2,
    };
  }

  function select(event) {
    const screen = screenPosition(event);
    camera.updateMatrixWorld();
    scene.updateMatrixWorld();
    raycaster.setFromCamera({ x: screen.ndcX, y: screen.ndcY }, camera);

    const selectable = new Map(world.entries()
      .filter(([id, object]) => object.visible && !environmentIds.has(id))
      .map(([id, object]) => [object, id]));
    const ground = raycaster.intersectObject(world.get("meadow"))[0];
    const closest = raycaster.intersectObjects([...selectable.keys()])[0];
    const hit = closest && (!ground || closest.distance < ground.distance) ? closest : undefined;
    let target = hit?.object;
    while (target && !selectable.has(target)) target = target.parent;

    if (target) selectedId = selectable.get(target);
    else if (ground) focus = { screen, groundPoint: ground.point };
    return target ? selectedId : null;
  }

  function refreshSelection(now) {
    const object = world.get(selectedId);
    indicators.update(object?.visible ? object : null, focus?.groundPoint, now);
  }

  function clearSelection() {
    selectedId = undefined;
  }

  function currentFocus() {
    return {
      ...(focus?.screen ?? screenPosition()),
      hitPoint: null, hitObjectId: null,
      groundPoint: focus ? point(focus.groundPoint) : null,
    };
  }

  function currentSelection(id) {
    const object = world.get(id);
    return object?.visible ? {
      id,
      name: runtime.get(id)?.definition.name ?? object.name,
      position: point(object.position), rotation: point(object.rotation), scale: point(object.scale),
    } : null;
  }

  function showFeedback(message, error = false, duration = 0) {
    clearTimeout(feedbackTimer);
    feedback.textContent = message;
    feedback.dataset.error = String(error);
    feedback.hidden = !message;
    if (message && duration) feedbackTimer = setTimeout(() => showFeedback(""), duration);
  }

  const cancelSpeech = bindSpeechInput(document.getElementById("world-mic"), input, showFeedback);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const instruction = input.value.trim();
    if (busy || !instruction) return;
    cancelSpeech();
    let requestId;
    const selectionId = selectedId;
    const restoreFocus = input.ownerDocument.activeElement === input;
    const started = performance.now();
    const stagesMs = {};
    let phase = "worldResourceBefore";
    let phaseStarted = started;
    let outcome = "failed";
    function begin(next) {
      const now = performance.now();
      stagesMs[phase] = Math.round(now - phaseStarted);
      phase = next;
      phaseStarted = now;
    }
    busy = true;
    input.disabled = true;
    form.hidden = true;
    effects.startCasting();
    form.setAttribute("aria-busy", "true");
    showFeedback("正在释放魔法");
    try {
      requestId = crypto.randomUUID();
      const pointerContext = currentFocus();
      const changeCount = (await worldChanges.refresh()).length;
      begin("sceneSnapshot");
      const selection = currentSelection(selectionId);
      const request = {
        protocolVersion: 1,
        requestId,
        worldRevision: revision(),
        instruction,
        context: {
          pointer: pointerContext,
          selection,
          camera: {
            position: point(camera.position),
            direction: point(camera.getWorldDirection(new THREE.Vector3())),
            fovDegrees: camera.fov,
          },
          scene: createSceneSnapshot({ scene, world, runtime, camera, selectedId: selection?.id }),
        },
      };
      begin("browserChannel");
      const connectionId = await componentQueries.connect();
      if (!connectionId) throw new Error("世界同步通道未连接，请重新发送指令。");
      if (request.worldRevision !== revision()) throw new Error("世界已发生变化，请重新发送指令。");
      begin("commandHttp");
      const response = await fetch("./api/world/commands", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Component-Connection": connectionId,
          "X-World-Change-Count": String(changeCount),
        },
        body: JSON.stringify(request),
      });
      const payload = await response.json().catch(() => null);
      effects.stopCasting();
      if (!response.ok) throw new Error(payload?.detail || `指令请求失败（HTTP ${response.status}）`);
      if (payload?.protocolVersion !== 1 || payload.requestId !== request.requestId ||
          payload.baseRevision !== request.worldRevision || typeof payload.message !== "string") {
        throw new Error("返回的世界操作协议与请求不匹配。");
      }
      if (payload.operations.length) {
        begin("worldResourceAfter");
        let batches = await worldChanges.refresh();
        if (!batches.some((batch) => batch.requestId === requestId)) batches = await worldChanges.refresh();
        if (!batches.some((batch) => batch.requestId === requestId)) {
          throw new Error("指令已保存，页面仍在等待世界资源同步。");
        }
      }
      effects.showTokenUsage(payload.totalTokens);
      showFeedback(payload.message, false, 1000);
      if (input.value.trim() === instruction) input.value = "";
      outcome = "ok";
    } catch (error) {
      console.warn("World command failed", { requestId, stage: phase, error });
      showFeedback("咒语释放失败", true, 1000);
    } finally {
      const failedStage = outcome === "failed" ? phase : undefined;
      begin();
      console.info("World command timing", {
        requestId, outcome, failedStage, totalMs: Math.round(phaseStarted - started), stagesMs,
      });
      busy = false;
      effects.stopCasting();
      input.disabled = false;
      form.hidden = false;
      form.setAttribute("aria-busy", "false");
      const inputDocument = input.ownerDocument;
      if (restoreFocus && inputDocument.activeElement === inputDocument.body
          && !inputDocument.defaultView.matchMedia("(pointer: coarse)").matches) {
        input.focus({ preventScroll: true });
      }
    }
  });

  return { select, clearSelection, refreshSelection, worldChanges, updateComponentCache: componentQueries.updateCache };
}
