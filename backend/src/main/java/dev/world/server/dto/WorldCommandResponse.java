package dev.world.server.dto;

import java.util.List;
import tools.jackson.databind.JsonNode;

public record WorldCommandResponse(
    int protocolVersion, String requestId, long baseRevision, String message, List<JsonNode> operations, Long totalTokens
) {}
