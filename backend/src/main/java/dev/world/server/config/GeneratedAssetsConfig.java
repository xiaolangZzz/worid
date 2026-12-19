package dev.world.server.config;

import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
class GeneratedAssetsConfig implements WebMvcConfigurer {
    private final Path frontendRoot;

    GeneratedAssetsConfig(@Value("${world.frontend-root:}") String configuredRoot) {
        Path current = Path.of("").toAbsolutePath();
        frontendRoot = !configuredRoot.isBlank() ? Path.of(configuredRoot).toAbsolutePath()
            : Files.isRegularFile(current.resolve("index.html")) ? current : current.resolve("..").normalize();
    }

    @Bean
    Path worldChangesFile() {
        return frontendRoot.resolve("assets/world/changes.json");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        Path generated = frontendRoot.resolve("assets/components/generated");
        var handler = registry.addResourceHandler("/assets/components/generated/**")
            .setCacheControl(CacheControl.noStore());
        handler.addResourceLocations(Files.isDirectory(generated) ? generated.toUri().toString()
            : "classpath:/static/assets/components/generated/");
        String worldLocation = worldChangesFile().getParent().toUri().toString();
        registry.addResourceHandler("/assets/world/**")
            .setCacheControl(CacheControl.noStore())
            .addResourceLocations(worldLocation.endsWith("/") ? worldLocation : worldLocation + "/");
    }
}
