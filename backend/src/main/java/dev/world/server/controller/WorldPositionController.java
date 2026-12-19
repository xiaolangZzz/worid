package dev.world.server.controller;

import dev.world.server.dto.WorldPositionUpdate;
import dev.world.server.service.WorldCommandService;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/world/positions")
class WorldPositionController {
    private final WorldCommandService world;

    WorldPositionController(WorldCommandService world) {
        this.world = world;
    }

    @GetMapping
    ResponseEntity<WorldPositionUpdate.Snapshot> read() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(world.positions());
    }

    @PostMapping
    ResponseEntity<WorldPositionUpdate.Snapshot> update(@Valid @RequestBody WorldPositionUpdate update) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(world.updatePositions(update));
    }
}
