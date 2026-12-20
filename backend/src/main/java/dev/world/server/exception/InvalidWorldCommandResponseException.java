package dev.world.server.exception;

import java.util.List;

public class InvalidWorldCommandResponseException extends RuntimeException {
    private final List<String> violations;

    public InvalidWorldCommandResponseException(String message) {
        this(message, List.of(message));
    }

    public InvalidWorldCommandResponseException(String message, List<String> violations) {
        super(message);
        this.violations = List.copyOf(violations);
    }

    public List<String> violations() {
        return violations;
    }
}
