export function createComponentQueryConnection(readDetails, revision, validateOperations) {
  let socket;
  let connectionId;
  let sync;
  let needsSync = false;
  const watched = new Set();
  const changed = new Set();

  function open() {
    if (socket?.readyState === WebSocket.OPEN && connectionId) return Promise.resolve(connectionId);
    const url = new URL("./api/world/component-query", location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    connectionId = undefined;
    const current = new WebSocket(url);
    socket = current;

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        resolve(null);
        current.close();
      }, 2500);
      const disconnected = () => {
        clearTimeout(timer);
        if (socket === current) {
          socket = undefined;
          connectionId = undefined;
          watched.clear();
          changed.clear();
          needsSync = false;
          sync?.finish(null);
        }
        resolve(null);
      };
      current.addEventListener("close", disconnected, { once: true });
      current.addEventListener("error", disconnected, { once: true });
      current.addEventListener("message", (event) => {
        if (socket !== current) return;
        const message = JSON.parse(event.data);
        if (message.type === "ready") {
          clearTimeout(timer);
          connectionId = message.connectionId;
          resolve(connectionId);
        } else if (message.type === "component.query") {
          const reply = { type: "component.details", queryId: message.queryId, worldRevision: revision(), details: null };
          try {
            reply.details = readDetails(message.instanceId);
            if (reply.details && !reply.details.animation?.playing) watched.add(message.instanceId);
            else watched.delete(message.instanceId);
          } catch {
            reply.failed = true;
            watched.delete(message.instanceId);
          }
          if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify(reply));
        } else if (message.type === "world.validate") {
          const reply = { type: "world.validated", validationId: message.validationId, valid: false };
          try {
            if (message.worldRevision !== revision()) {
              reply.reason = "scene_changed";
            } else {
              validateOperations(message.operations);
              reply.valid = true;
            }
          } catch (error) {
            reply.error = error.message;
          }
          if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify(reply));
        } else if (message.type === "component.cache-synced" && message.syncId === sync?.id) {
          sync.finish(connectionId);
        }
      });
    });
  }

  async function connect() {
    const id = await open();
    if (!id || !needsSync) return id;
    const current = socket;
    needsSync = false;
    return new Promise((resolve) => {
      const syncId = crypto.randomUUID();
      const timer = setTimeout(() => {
        sync.finish(null);
        current.close();
      }, 2500);
      sync = {
        id: syncId,
        finish(value) {
          clearTimeout(timer);
          sync = undefined;
          resolve(value);
        },
      };
      current.send(JSON.stringify({ type: "component.cache-sync", syncId }));
    });
  }

  function updateCache(ids) {
    const wasQueued = changed.size > 0;
    for (const id of ids) if (watched.has(id)) changed.add(id);
    if (wasQueued || !changed.size) return;
    queueMicrotask(() => {
      if (socket?.readyState !== WebSocket.OPEN) {
        changed.clear();
        return;
      }
      for (const instanceId of changed) {
        let details = null;
        try {
          const current = readDetails(instanceId);
          if (current && !current.animation?.playing) details = current;
        } catch {
          // The next tool call can retry the detail lookup.
        }
        if (!details) watched.delete(instanceId);
        socket.send(JSON.stringify({ type: "component.cache-update", instanceId, details }));
        needsSync = true;
      }
      changed.clear();
    });
  }

  return { connect, updateCache };
}
