package dev.world.server.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

public record WorldCommandRequest(
    @NotNull @Min(1) @Max(1) Integer protocolVersion,
    @NotBlank @Pattern(regexp = "[a-zA-Z0-9-]{1,64}") String requestId,
    @NotNull @PositiveOrZero Long worldRevision,
    @NotBlank @Size(max = 500) String instruction,
    @NotNull @Valid Context context
) {
    public record Context(
        @NotNull @Valid Pointer pointer,
        @Valid Selection selection,
        @NotNull @Valid Camera camera,
        @Valid WorldSceneSnapshot scene
    ) {}

    public record Point(@NotNull Double x, @NotNull Double y, @NotNull Double z) {}

    public record Pointer(
        @NotNull Double x, @NotNull Double y,
        @NotNull @Positive Integer viewportWidth, @NotNull @Positive Integer viewportHeight,
        @NotNull Double ndcX, @NotNull Double ndcY,
        @Valid Point hitPoint, @Valid Point groundPoint, @Size(max = 128) String hitObjectId
    ) {}

    public record Selection(
        @NotBlank @Size(max = 128) String id, @NotBlank @Size(max = 128) String name,
        @NotNull @Valid Point position, @NotNull @Valid Point rotation, @NotNull @Valid Point scale
    ) {}

    public record Camera(
        @NotNull @Valid Point position, @NotNull @Valid Point direction, @NotNull @Positive Double fovDegrees
    ) {}
}
