package dev.world.server.validation;

import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import dev.world.server.exception.InvalidWorldCommandResponseException;
import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
public class WorldPlanModelSchema {
    private static final Logger LOG = LoggerFactory.getLogger(WorldPlanModelSchema.class);
    private final ObjectMapper mapper;
    private final Schema schema;
    private final String json;

    WorldPlanModelSchema(ObjectMapper mapper) throws IOException {
        this.mapper = mapper;
        var resource = new ClassPathResource("schema/world-command-response.schema.json");
        ObjectNode response;
        try (var input = resource.getInputStream()) {
            response = (ObjectNode) mapper.readTree(input);
        }
        ((ObjectNode) response.get("properties")).retain(List.of("message", "operations"));
        var modelSchema = adapt(response);
        schema = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12).getSchema(modelSchema);
        json = mapper.writeValueAsString(modelSchema);
    }

    public String json() {
        return json;
    }

    public void validateAndRemoveOptionalNulls(JsonNode plan) {
        var errors = schema.validate(plan);
        if (!errors.isEmpty()) {
            var violations = errors.stream().limit(5)
                .map(error -> error.getInstanceLocation() + " (" + error.getKeyword() + ")").toList();
            LOG.warn("World plan model schema validation failed: errorCount={}, violations={}", errors.size(), violations);
            throw new InvalidWorldCommandResponseException("模型返回的世界操作不符合结构化输出协议。",
                errors.stream().map(error -> error.getInstanceLocation() + " " + error.getMessage()).toList());
        }
        removeNullFields(plan);
    }

    // Keep the provider's structural subset. The response schema still enforces ranges and conditional rules.
    private ObjectNode adapt(JsonNode source) {
        var result = mapper.createObjectNode();
        for (String key : List.of("type", "$ref", "enum")) {
            if (source.has(key)) result.set(key, source.get(key));
        }
        if (source.has("const")) {
            var value = source.get("const");
            result.put("type", literalType(value));
            result.putArray("enum").add(value);
        }
        if (source.has("enum") && !result.has("type")) {
            result.put("type", literalType(source.get("enum").get(0)));
        }
        if (source.has("items")) result.set("items", adapt(source.get("items")));
        if (source.has("oneOf")) {
            var choices = result.putArray("anyOf");
            source.get("oneOf").forEach(choice -> choices.add(adapt(choice)));
        }
        if (source.has("$defs")) {
            var definitions = result.putObject("$defs");
            source.get("$defs").properties().forEach(field -> definitions.set(field.getKey(), adapt(field.getValue())));
        }
        if (source.has("properties")) {
            var originallyRequired = new HashSet<String>();
            source.path("required").forEach(field -> originallyRequired.add(field.asText()));
            var properties = result.putObject("properties");
            var required = result.putArray("required");
            result.put("additionalProperties", false);
            for (var field : source.get("properties").properties()) {
                var name = field.getKey();
                var property = adapt(field.getValue());
                if (!originallyRequired.contains(name)) {
                    var nullable = mapper.createObjectNode();
                    nullable.putArray("anyOf").add(property).addObject().put("type", "null");
                    property = nullable;
                }
                properties.set(name, property);
                required.add(name);
            }
        }
        return result;
    }

    private static String literalType(JsonNode value) {
        return switch (value.getNodeType()) {
            case STRING -> "string";
            case NUMBER -> value.isIntegralNumber() ? "integer" : "number";
            case BOOLEAN -> "boolean";
            case NULL -> "null";
            default -> throw new IllegalArgumentException("Model schema enum values must be scalar");
        };
    }

    // Validation above limits nulls to optional object fields. The existing protocol uses omission.
    private static void removeNullFields(JsonNode node) {
        if (node instanceof ObjectNode object) object.removeNulls();
        if (node.isObject() || node.isArray()) node.forEach(WorldPlanModelSchema::removeNullFields);
    }
}
