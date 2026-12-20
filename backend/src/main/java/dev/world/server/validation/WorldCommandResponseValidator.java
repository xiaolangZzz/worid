package dev.world.server.validation;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import dev.world.server.dto.WorldCommandResponse;
import dev.world.server.exception.InvalidWorldCommandResponseException;
import java.io.IOException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class WorldCommandResponseValidator {
    private static final Logger LOG = LoggerFactory.getLogger(WorldCommandResponseValidator.class);
    private final ObjectMapper mapper;
    private final Schema responseSchema;

    WorldCommandResponseValidator(ObjectMapper mapper) throws IOException {
        this.mapper = mapper;
        try (var input = new ClassPathResource("schema/world-command-response.schema.json").getInputStream()) {
            responseSchema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12)
                .getSchema(mapper.readTree(input));
        }
    }

    public void validate(WorldCommandResponse response) {
        var errors = responseSchema.validate(mapper.valueToTree(response));
        if (!errors.isEmpty()) {
            var violations = errors.stream().limit(5)
                .map(error -> error.getInstanceLocation() + " (" + error.getKeyword() + ")").toList();
            LOG.warn("World plan schema validation failed: errorCount={}, violations={}", errors.size(), violations);
            throw new InvalidWorldCommandResponseException("世界操作未通过协议校验。",
                errors.stream().map(error -> error.getInstanceLocation() + " " + error.getMessage()).toList());
        }
    }
}
