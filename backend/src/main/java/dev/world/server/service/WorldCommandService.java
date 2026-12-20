package dev.world.server.service;

import dev.world.server.dto.WorldCommandRequest;
import dev.world.server.dto.WorldCommandResponse;
import dev.world.server.dto.WorldPositionUpdate;
import dev.world.server.exception.InvalidWorldCommandResponseException;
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
        var accepted = planAndValidate(request, connectionId, changeCount);
        if (!accepted.operations().isEmpty()) {
            WorldCommandTiming.run("worldFileWrite", () -> changes.append(changeCount, accepted));
        }
        return accepted;
    }

    private WorldCommandResponse planAndValidate(WorldCommandRequest request, String connectionId, long changeCount) {
        var firstOutput = WorldCommandTiming.measure("planning", () -> planner.generate(request, connectionId));
        try {
            return validate(request, connectionId, firstOutput);
        } catch (InvalidWorldCommandResponseException invalid) {
            WorldCommandTiming.repairing();
            WorldCommandTiming.run("worldFileCheck", () -> changes.check(changeCount));
            var corrected = WorldCommandTiming.measure("repairPlanning",
                () -> planner.repair(request, connectionId, firstOutput, invalid.violations()));
            return validate(request, connectionId, corrected);
        }
    }

    private WorldCommandResponse validate(WorldCommandRequest request, String connectionId, String output) {
        var plan = WorldCommandTiming.measure("modelReplyParse", () -> planner.parse(output));
        var response = new WorldCommandResponse(1, request.requestId(), request.worldRevision(),
            plan.message(), plan.operations(), WorldCommandTiming.totalTokens());
        WorldCommandTiming.run("responseSchema", () -> validator.validate(response));
        if (!response.operations().isEmpty()) {
            WorldCommandTiming.run("browserValidation", () -> {
                var failure = channel.validateOperations(connectionId, response);
                if (failure == null) return;
                if (failure.repairable()) throw new InvalidWorldCommandResponseException(failure.message());
                throw new ResponseStatusException(HttpStatus.CONFLICT, failure.message());
            });
        }
        return response;
    }
}
