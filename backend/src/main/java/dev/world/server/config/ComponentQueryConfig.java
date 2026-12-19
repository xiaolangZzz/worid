package dev.world.server.config;

import dev.world.server.service.ComponentQueryChannel;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
class ComponentQueryConfig implements WebSocketConfigurer {
    private final ComponentQueryChannel channel;

    ComponentQueryConfig(ComponentQueryChannel channel) {
        this.channel = channel;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(channel, "/api/world/component-query");
    }
}
