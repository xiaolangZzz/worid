package dev.world.server.exception;

public class InvalidWorldCommandResponseException extends RuntimeException {
    public InvalidWorldCommandResponseException() {
        super("世界操作未通过协议校验");
    }

    public InvalidWorldCommandResponseException(String message) {
        super(message);
    }
}
