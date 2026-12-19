package dev.world.server.service;

import dev.world.server.dto.WorldCommandResponse;
import dev.world.server.dto.WorldPositionUpdate;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
class WorldChangesStore {
    private static final Logger LOG = LoggerFactory.getLogger(WorldChangesStore.class);
    private static final long[] PUBLISH_RETRY_MS = {25, 50, 100, 200, 400, 800};
    private static final long CAMERA_TTL = TimeUnit.SECONDS.toNanos(30);
    private static final Set<String> ENVIRONMENT = Set.of("meadow", "cabin-path", "sky");
    private final Path batchesDirectory;
    private final ObjectMapper mapper;
    private final Map<String, Camera> cameras = new HashMap<>();
    private final Map<String, WorldPositionUpdate.ObjectPosition> objectPositions = new HashMap<>();
    private final Map<String, WorldPositionUpdate.Point> objectRotations = new HashMap<>();
    private long batchCount;

    private record Camera(long sequence, long updated, WorldPositionUpdate.Point position) {}

    WorldChangesStore(@Qualifier("worldChangesFile") Path file, ObjectMapper mapper) throws IOException {
        this.mapper = mapper;
        batchesDirectory = file.resolveSibling("batches");
        Files.createDirectories(batchesDirectory);
        if (Files.notExists(file)) {
            Files.writeString(file, "{\"batches\": []}\n", StandardOpenOption.CREATE_NEW);
        }
        var legacyBatches = mapper.readTree(file.toFile()).path("batches");
        if (!legacyBatches.isArray()) throw new IOException("Expected an array of world operation batches in " + file);
        batchCount = legacyBatches.size();
        while (Files.isRegularFile(batchesDirectory.resolve((batchCount + 1) + ".json"))) batchCount++;
    }

    synchronized long count() {
        return batchCount;
    }

    synchronized void check(long count) {
        checkCount(count);
    }

    synchronized WorldPositionUpdate.Snapshot positions(WorldPositionUpdate update) {
        long now = System.nanoTime();
        cameras.values().removeIf(camera -> now - camera.updated() >= CAMERA_TTL);
        boolean accepted = false;
        if (update != null) {
            var rotations = update.rotations() == null ? Map.<String, WorldPositionUpdate.Point>of() : update.rotations();
            if (update.objects().keySet().stream().anyMatch(ENVIRONMENT::contains)
                || rotations.keySet().stream().anyMatch(ENVIRONMENT::contains)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "环境对象不能通过位置接口变更。");
            }
            var previous = cameras.get(update.clientId());
            if (previous == null || update.sequence() > previous.sequence()) {
                cameras.put(update.clientId(), new Camera(update.sequence(), now, update.camera()));
                if (update.batchCount() == batchCount) {
                    objectPositions.putAll(update.objects());
                    objectRotations.putAll(rotations);
                    accepted = true;
                }
            }
        }
        var liveCameras = new HashMap<String, WorldPositionUpdate.Point>();
        cameras.forEach((id, camera) -> liveCameras.put(id, camera.position()));
        return new WorldPositionUpdate.Snapshot(batchCount, accepted, liveCameras,
            Map.copyOf(objectPositions), Map.copyOf(objectRotations));
    }

    synchronized void append(long count, WorldCommandResponse response) {
        checkCount(count);
        var destination = batchesDirectory.resolve((batchCount + 1) + ".json");
        Path temporary = null;
        String phase = "stage";
        try {
            temporary = Files.createTempFile(batchesDirectory.getParent(), ".changes-", ".tmp");
            mapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(),
                Map.of("requestId", response.requestId(), "operations", response.operations()));
            phase = "publish";
            publish(temporary, destination);
            batchCount++;
            for (var operation : response.operations()) {
                if (!operation.path("type").asText().equals("object.update")) continue;
                var id = operation.path("objectId").asText();
                var transform = operation.path("transform");
                if (transform.has("position")) objectPositions.remove(id);
                if (transform.has("rotation")) objectRotations.remove(id);
            }
        } catch (IOException | RuntimeException error) {
            throw storageError(phase, destination, error);
        } finally {
            if (temporary != null) {
                try {
                    Files.deleteIfExists(temporary);
                } catch (IOException | SecurityException error) {
                    LOG.warn("World resource staging cleanup failed: file={}, errorType={}",
                        temporary, error.getClass().getSimpleName());
                }
            }
        }
    }

    private void publish(Path temporary, Path destination) throws IOException {
        for (int attempt = 0; ; attempt++) {
            try {
                if (Files.exists(destination)) throw new FileAlreadyExistsException(destination.toString());
                Files.move(temporary, destination, StandardCopyOption.ATOMIC_MOVE);
                if (attempt > 0) LOG.info("World resource publish recovered: retries={}", attempt);
                return;
            } catch (AtomicMoveNotSupportedException | NoSuchFileException | FileAlreadyExistsException error) {
                throw error;
            } catch (FileSystemException error) {
                if (attempt == PUBLISH_RETRY_MS.length) throw error;
                try {
                    Thread.sleep(PUBLISH_RETRY_MS[attempt]);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Interrupted while waiting to publish world resource", interrupted);
                }
            }
        }
    }

    private void checkCount(long count) {
        if (batchCount != count) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "世界已有新变动，请等待同步后重试。");
        }
    }

    private static ResponseStatusException storageError(String phase, Path file, Exception error) {
        var cause = error instanceof FileSystemException ? error : error.getCause();
        LOG.error("World resource operation failed: phase={}, file={}, errorType={}, reason={}",
            phase, file, error.getClass().getSimpleName(),
            cause instanceof FileSystemException fileError ? fileError.getReason() : null);
        return new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "无法读取或保存世界资源。", error);
    }
}
