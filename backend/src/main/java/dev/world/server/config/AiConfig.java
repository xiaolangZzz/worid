package dev.world.server.config;

import dev.world.server.service.WorldCommandTiming;
import io.micrometer.observation.ObservationRegistry;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class AiConfig {

    @Bean
    @ConditionalOnMissingBean(ObservationRegistry.class)
    ObservationRegistry observationRegistry() {
        return ObservationRegistry.create();
    }

    @Bean
    public ChatClient chatClient(ChatClient.Builder builder, ObservationRegistry registry) {
        registry.observationConfig().observationHandler(WorldCommandTiming.modelObserver());
        return builder.build();
    }

}
