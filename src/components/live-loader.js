const manifestUrl = new URL("../../assets/components/generated/manifest.json", import.meta.url);
const pollInterval = 2000;
const componentFilename = /^[a-z0-9][a-z0-9._-]*\.json$/i;

async function readJson(url) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function manifestEntries(manifest) {
  if (!Array.isArray(manifest?.components)) throw new Error("清单需要 components 数组");
  const entries = new Map();
  for (const entry of manifest.components) {
    const { id, file, revision } = entry ?? {};
    if (typeof id !== "string" || !id.trim() || entries.has(id)) throw new Error("清单中的实例 ID 为空或重复");
    if (typeof file !== "string" || !componentFilename.test(file) || file.toLowerCase() === "manifest.json") {
      throw new Error(`${id} 的 file 需要是当前目录中的 JSON 文件名`);
    }
    if (!Number.isSafeInteger(revision) || revision < 1) throw new Error(`${id} 的 revision 需要是正整数`);
    entries.set(id, entry);
  }
  return entries;
}

export function watchComponentManifest(runtime, onError) {
  const mounted = new Map();
  const errors = new Map();

  function report(id, error) {
    const message = error.message || String(error);
    if (errors.get(id) === message) return;
    errors.set(id, message);
    onError(id, message);
  }

  async function reconcile(id, entry) {
    const signature = JSON.stringify(entry);
    const previous = mounted.get(id);
    const ownsInstance = !!previous && runtime.get(id) === previous.instance;
    if (previous && !ownsInstance && runtime.get(id)) return;
    if (ownsInstance && previous.signature === signature) {
      errors.delete(id);
      return;
    }

    try {
      const { file, revision, ...options } = entry;
      const definition = await readJson(new URL(file, manifestUrl));
      const stillOwnsInstance = ownsInstance && runtime.get(id) === previous.instance;
      const instance = stillOwnsInstance ? runtime.replace(definition, options) : runtime.add(definition, options);
      mounted.set(id, { signature, instance });
      errors.delete(id);
    } catch (error) {
      report(id, error);
    }
  }

  async function poll() {
    try {
      const entries = manifestEntries(await readJson(manifestUrl));
      errors.delete(null);
      for (const [id, record] of mounted) {
        if (entries.has(id)) continue;
        if (runtime.get(id) === record.instance) runtime.remove(id);
        mounted.delete(id);
      }
      for (const id of errors.keys()) {
        if (!entries.has(id)) errors.delete(id);
      }
      await Promise.all([...entries].map(([id, entry]) => reconcile(id, entry)));
    } catch (error) {
      report(null, error);
    } finally {
      setTimeout(poll, pollInterval);
    }
  }

  return poll();
}
