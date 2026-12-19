package dev.world.server.service;

import dev.world.server.dto.WorldCommandRequest;
import dev.world.server.dto.WorldCommandResponse;
import dev.world.server.dto.WorldPositionUpdate;
import dev.world.server.validation.WorldCommandResponseValidator;
import org.springframework.stereotype.Service;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Service
public class WorldCommandService {
    private final WorldCommandPlanner planner;
    private final WorldCommandResponseValidator validator;
    private final ComponentQueryChannel channel;
    private final WorldChangesStore changes;

    WorldCommandService(WorldCommandPlanner planner, WorldCommandResponseValidator validator,
                        ComponentQueryChannel channel, WorldChangesStore changes) {
        this.planner = planner;
        this.validator = validator;
        this.channel = channel;
        this.changes = changes;
    }

    public long changeCount() {
        return changes.count();
    }

    public WorldPositionUpdate.Snapshot positions() {
        return changes.positions(null);
    }

    public WorldPositionUpdate.Snapshot updatePositions(WorldPositionUpdate update) {
        return changes.positions(update);
    }

    public WorldCommandResponse execute(WorldCommandRequest request, String connectionId, long changeCount) {
        WorldCommandTiming.run("worldFileCheck", () -> changes.check(changeCount));
        var plan = WorldCommandTiming.measure("planning", () -> planner.plan(request, connectionId));
        var response = new WorldCommandResponse(1, request.requestId(), request.worldRevision(),
            plan.message(), plan.operations(), WorldCommandTiming.totalTokens());
        WorldCommandTiming.run("responseSchema", () -> validator.validate(response));
        if (!response.operations().isEmpty()) {
            WorldCommandTiming.run("browserValidation", () -> {
                var error = channel.validateOperations(connectionId, response);
                if (error != null) throw new ResponseStatusException(HttpStatus.CONFLICT, error);
            });
            WorldCommandTiming.run("worldFileWrite", () -> changes.append(changeCount, response));
        }
        return response;
    }
}
