const changesUrl = new URL("../assets/world/changes.json", import.meta.url);
const batchesUrl = new URL("batches/", changesUrl);
const changeIndexUrl = new URL("../api/world/commands", import.meta.url);

async function readJson(url) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`世界资源读取失败（HTTP ${response.status}）。`);
  return response.json();
}

export function watchWorldChanges(operations, initialManifest, play, onError) {
  const applied = [];
  let pending;
  let initialized = false;
  let legacyBatches;

  async function read() {
    await initialManifest;
    if (!legacyBatches) {
      const { batches } = await readJson(changesUrl);
      if (!Array.isArray(batches)) throw new Error("世界资源中的操作记录格式无效。");
      legacyBatches = batches;
    }
    const { batchCount } = await readJson(changeIndexUrl);
    if (!Number.isSafeInteger(batchCount) || batchCount < Math.max(applied.length, legacyBatches.length)) {
      throw new Error("服务器上的世界资源已重置，请重新打开页面。");
    }
    while (applied.length < batchCount) {
      const index = applied.length;
      const batch = index < legacyBatches.length
        ? legacyBatches[index] : await readJson(new URL(`${index + 1}.json`, batchesUrl));
      if (typeof batch?.requestId !== "string") throw new Error("世界资源中的操作记录格式无效。");
      if (initialized) {
        operations.validate(batch.operations);
        await play(batch.operations, () => operations.apply(batch.operations));
      } else {
        operations.apply(batch.operations);
      }
      applied.push({ requestId: batch.requestId });
    }
    initialized = true;
    return applied;
  }

  function refresh() {
    pending ??= read().finally(() => { pending = undefined; });
    return pending;
  }

  let previousError;
  async function poll() {
    try {
      await refresh();
      previousError = undefined;
    } catch (error) {
      if (previousError !== error.message) onError(error.message);
      previousError = error.message;
    } finally {
      setTimeout(poll, 2000);
    }
  }

  poll();
  return { refresh, batchCount: () => applied.length, ready: () => initialized };
}
