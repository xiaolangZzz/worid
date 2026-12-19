package dev.world.server.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.Map;

public record WorldPositionUpdate(
    @NotBlank @Pattern(regexp = "[a-f0-9]{32}") String clientId,
    @NotNull @PositiveOrZero Long sequence,
    @NotNull @PositiveOrZero Long batchCount,
    @NotNull @Valid Point camera,
    @NotNull @Size(max = 128) Map<@NotBlank @Size(max = 128) String, @NotNull @Valid ObjectPosition> objects,
    @Size(max = 128) Map<@NotBlank @Size(max = 128) String, @NotNull @Valid Point> rotations
) {
    public record Point(@NotNull Double x, @NotNull Double y, @NotNull Double z) {
        @AssertTrue @JsonIgnore
        public boolean isFinite() {
            return finite(x) && finite(y) && finite(z);
        }
    }

    public record ObjectPosition(@NotNull @Valid Point position, Double heightAboveGround) {
        @AssertTrue @JsonIgnore
        public boolean isFinite() {
            return heightAboveGround == null || Double.isFinite(heightAboveGround);
        }
    }

    public record Snapshot(long batchCount, boolean accepted, Map<String, Point> cameras,
                           Map<String, ObjectPosition> objects, Map<String, Point> rotations) {}

    private static boolean finite(Double value) {
        return value != null && Double.isFinite(value);
    }
}
