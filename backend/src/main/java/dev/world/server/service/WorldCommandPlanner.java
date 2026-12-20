package dev.world.server.service;

import dev.world.server.dto.WorldCommandRequest;
import java.util.List;
import tools.jackson.databind.JsonNode;

public interface WorldCommandPlanner {
    String generate(WorldCommandRequest request, String connectionId);

    String repair(WorldCommandRequest request, String connectionId, String previousOutput, List<String> violations);

    Plan parse(String output);

    record Plan(String message, List<JsonNode> operations) {}
}
