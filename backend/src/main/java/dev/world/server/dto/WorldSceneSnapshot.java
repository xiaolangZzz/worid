package dev.world.server.dto;

import dev.world.server.dto.WorldCommandRequest.Point;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;

public record WorldSceneSnapshot(
    @NotBlank String name,
    @NotNull @PositiveOrZero Integer totalObjects,
    @NotNull @Size(max = 256) List<@NotNull @Valid SceneObject> objects,
    @NotNull @Valid Terrain terrain,
    @NotNull @Valid Sky sky
) {
    public record SceneObject(
        @NotBlank String id,
        @NotBlank String name,
        @NotBlank String kind,
        String definitionId,
        @NotNull @Valid Point position,
        @Valid Bounds bounds,
        @NotNull @Valid CameraRelativePosition relativeToCamera,
        @NotNull Boolean visible,
        @NotNull Boolean inView,
        @NotNull Boolean transformable
    ) {}

    public record Bounds(@NotNull @Valid Point min, @NotNull @Valid Point max) {}

    public record CameraRelativePosition(@NotNull Double right, @NotNull Double up, @NotNull Double forward) {}

    public record Terrain(@NotBlank String id, @NotNull @Valid Bounds bounds) {}

    public record Sky(
        @NotBlank String id,
        @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String horizon,
        @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String blue,
        @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String zenith
    ) {}
}
