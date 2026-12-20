package dev.world.server.service;

import dev.world.server.dto.WorldCommandResponse;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class ComponentQueryChannel extends TextWebSocketHandler {
    private final ObjectMapper mapper;
    private final Map<String, Connection> connections = new ConcurrentHashMap<>();

    ComponentQueryChannel(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws IOException {
        session.setTextMessageSizeLimit(1024 * 1024);
        String id = UUID.randomUUID().toString();
        session.getAttributes().put("componentConnectionId", id);
        var connection = new Connection(new ConcurrentWebSocketSessionDecorator(session, 2000, 64 * 1024));
        connections.put(id, connection);
        try {
            send(connection, Map.of("type", "ready", "connectionId", id));
        } catch (IOException | RuntimeException error) {
            disconnect(session);
            throw error;
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) throws IOException {
        var id = (String) session.getAttributes().get("componentConnectionId");
        var connection = id == null ? null : connections.get(id);
        if (connection == null) return;
        var payload = mapper.readTree(message.getPayload());
        switch (payload.path("type").asText("")) {
            case "component.details" -> receiveDetails(connection, payload);
            case "world.validated" -> {
                var validation = connection.validations.get(payload.path("validationId").asText(""));
                if (validation != null) validation.complete(payload);
            }
            case "component.cache-update" -> {
                var instanceId = payload.path("instanceId").asText("");
                connection.cache.computeIfPresent(instanceId, (idKey, cached) ->
                    cacheable(idKey, payload.path("details")) ? payload.get("details") : null);
            }
            case "component.cache-sync" -> send(connection,
                Map.of("type", "component.cache-synced", "syncId", payload.path("syncId").asText("")));
            default -> { }
        }
    }

    private void receiveDetails(Connection connection, JsonNode payload) {
        if (!payload.path("worldRevision").isIntegralNumber() || !payload.has("details")) return;
        var pending = connection.pending.remove(payload.path("queryId").asText(""));
        if (pending == null) return;
        var details = payload.get("details");
        if (!payload.path("failed").asBoolean(false) && cacheable(pending.instanceId(), details)) {
            connection.cache.put(pending.instanceId(), details);
        } else {
            connection.cache.remove(pending.instanceId());
        }
        pending.reply().complete(payload);
    }

    private static boolean cacheable(String instanceId, JsonNode details) {
        return details.isObject() && instanceId.equals(details.path("id").asText(""))
            && !details.path("animation").path("playing").asBoolean(false);
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        disconnect(session);
    }

    private void disconnect(WebSocketSession session) {
        var id = (String) session.getAttributes().get("componentConnectionId");
        var connection = id == null ? null : connections.remove(id);
        if (connection != null) {
            connection.pending.values().forEach(pending -> pending.reply().complete(null));
            connection.validations.values().forEach(validation -> validation.complete(null));
        }
    }

    public record ValidationFailure(String message, boolean repairable) {}

    public ValidationFailure validateOperations(String connectionId, WorldCommandResponse response) {
        var connection = connectionId == null ? null : connections.get(connectionId);
        var unavailable = new ValidationFailure("无法确认操作适用于当前场景，请重新发送指令。", false);
        if (connection == null || !connection.session.isOpen()) return unavailable;
        String id = UUID.randomUUID().toString();
        var result = new CompletableFuture<JsonNode>();
        connection.validations.put(id, result);
        try {
            send(connection, Map.of("type", "world.validate", "validationId", id,
                "worldRevision", response.baseRevision(), "operations", response.operations()));
            var reply = result.get(5, TimeUnit.SECONDS);
            if (reply == null) return unavailable;
            if (reply.path("valid").asBoolean(false)) return null;
            String stale = "世界已有新变动，请重新发送指令。";
            String error = reply.path("error").asText("");
            if (reply.path("reason").asText("").equals("scene_changed") || error.equals(stale)) {
                return new ValidationFailure(stale, false);
            }
            return error.isBlank() ? unavailable : new ValidationFailure(error, true);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return unavailable;
        } catch (IOException | ExecutionException | TimeoutException | IllegalStateException error) {
            return unavailable;
        } finally {
            connection.validations.remove(id);
        }
    }

    public Result query(String connectionId, long expectedRevision, String instanceId) {
        long started = System.nanoTime();
        if (instanceId == null || instanceId.isBlank() || instanceId.length() > 128) {
            return WorldCommandTiming.detailQuery("none", started, new Result("invalid_id", null, null));
        }
        var connection = connectionId == null ? null : connections.get(connectionId);
        if (connection == null || !connection.session.isOpen()) {
            return WorldCommandTiming.detailQuery("none", started, new Result("unavailable", null, null));
        }
        var cached = connection.cache.get(instanceId);
        if (cached != null) {
            return WorldCommandTiming.detailQuery("cache", started, new Result("found", expectedRevision, cached));
        }
        var result = queryBrowser(connection, expectedRevision, instanceId);
        return WorldCommandTiming.detailQuery("browser", started, result);
    }

    private Result queryBrowser(Connection connection, long expectedRevision, String instanceId) {
        String queryId = UUID.randomUUID().toString();
        var replyFuture = new CompletableFuture<JsonNode>();
        connection.pending.put(queryId, new PendingQuery(instanceId, replyFuture));
        try {
            send(connection, Map.of("type", "component.query", "queryId", queryId, "instanceId", instanceId));
            var reply = replyFuture.get(5, TimeUnit.SECONDS);
            if (reply == null) return new Result("unavailable", null, null);
            long revision = reply.path("worldRevision").asLong(-1);
            if (revision != expectedRevision) return new Result("scene_changed", revision, null);
            if (reply.path("failed").asBoolean(false)) return new Result("unavailable", revision, null);
            var details = reply.get("details");
            if (details.isNull()) return new Result("not_found", revision, null);
            if (!details.isObject() || !instanceId.equals(details.path("id").asText(""))) {
                return new Result("unavailable", revision, null);
            }
            return new Result("found", revision, details);
        } catch (TimeoutException error) {
            return new Result("timeout", null, null);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return new Result("unavailable", null, null);
        } catch (IOException | ExecutionException | IllegalStateException error) {
            return new Result("unavailable", null, null);
        } finally {
            connection.pending.remove(queryId);
        }
    }

    private void send(Connection connection, Map<String, ?> message) throws IOException {
        connection.session.sendMessage(new TextMessage(mapper.writeValueAsString(message)));
    }

    private static class Connection {
        final WebSocketSession session;
        final Map<String, PendingQuery> pending = new ConcurrentHashMap<>();
        final Map<String, JsonNode> cache = new ConcurrentHashMap<>();
        final Map<String, CompletableFuture<JsonNode>> validations = new ConcurrentHashMap<>();

        Connection(WebSocketSession session) {
            this.session = session;
        }
    }

    private record PendingQuery(String instanceId, CompletableFuture<JsonNode> reply) {}

    public record Result(String status, Long worldRevision, JsonNode details) {}
}
