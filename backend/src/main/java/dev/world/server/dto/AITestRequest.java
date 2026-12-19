package dev.world.server.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AITestRequest(@NotBlank
                            @Size(max = 500) String instruction){



}
