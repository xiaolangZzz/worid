package dev.world.server.controller;

import java.util.Map;
import dev.world.server.dto.WorldCommandRequest;
import dev.world.server.dto.WorldCommandResponse;
import dev.world.server.exception.InvalidWorldCommandResponseException;
import dev.world.server.service.WorldCommandService;
import dev.world.server.service.WorldCommandTiming;
import jakarta.validation.Valid;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class WorldCommandController {
    private static final Logger LOG = LoggerFactory.getLogger(WorldCommandController.class);
    private final WorldCommandService service;

    WorldCommandController(WorldCommandService service) {
        this.service = service;
    }

    @GetMapping("/api/world/commands")
    ResponseEntity<Map<String, Long>> changeIndex() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(Map.of("batchCount", service.changeCount()));
    }

    @PostMapping("/api/world/commands")
    WorldCommandResponse execute(@Valid @RequestBody WorldCommandRequest request,
                                 @RequestHeader(value = "X-Component-Connection", required = false) String connectionId,
                                 @RequestHeader(value = "X-World-Change-Count", defaultValue = "0") long changeCount) {
        try (var requestContext = MDC.putCloseable("requestId", request.requestId());
             var timing = WorldCommandTiming.start()) {
            var scene = request.context().scene();
            LOG.info("World command received: revision={}, sceneObjects={}",
                request.worldRevision(), scene == null ? 0 : scene.objects().size());
            var response = service.execute(request, connectionId, changeCount);
            timing.completed(response.operations().size());
            return response;
        } catch (InvalidWorldCommandResponseException error) {
            var failure = new ResponseStatusException(HttpStatus.BAD_GATEWAY, error.getMessage(), error);
            failure.getBody().setProperty("requestId", request.requestId());
            throw failure;
        }
    }
}
