package dev.world.server.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AITestResponse(@NotBlank
                            @Size(max = 500) String responseMsg){

}
