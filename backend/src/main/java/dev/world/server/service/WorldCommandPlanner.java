package dev.world.server.service;

import dev.world.server.dto.WorldCommandRequest;
import java.util.List;
import tools.jackson.databind.JsonNode;

public interface WorldCommandPlanner {
    Plan plan(WorldCommandRequest request, String connectionId);

    record Plan(String message, List<JsonNode> operations) {}
}
