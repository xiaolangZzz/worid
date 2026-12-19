package dev.world.server.service.impl;

import com.openai.errors.OpenAIException;
import com.openai.errors.OpenAIServiceException;
import dev.world.server.dto.WorldCommandRequest;
import dev.world.server.exception.InvalidWorldCommandResponseException;
import dev.world.server.service.ComponentDetailsTool;
import dev.world.server.service.ComponentQueryChannel;
import dev.world.server.service.WorldCommandPlanner;
import dev.world.server.service.WorldCommandTiming;
import dev.world.server.validation.WorldPlanModelSchema;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.openai.OpenAiChatModel.ResponseFormat;
import org.springframework.ai.openai.responses.OpenAiResponsesChatOptions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;

@Service
public class AIWorldCommandPlanner implements WorldCommandPlanner {
    private static final Logger LOG = LoggerFactory.getLogger(AIWorldCommandPlanner.class);
    private static final Pattern JSON_FENCE = Pattern.compile(
        "\\A```(?:json)?[\\t ]*\\R(.+?)\\R```[\\t ]*\\z", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern TOKEN = Pattern.compile("(?i)\\b(?:Bearer[\\t ]+[a-z0-9._~+/=-]{8,}|sk-[a-z0-9_-]{8,})");
    private static final Pattern CONTROL = Pattern.compile("[\\p{Cntrl}\\p{Cf}\\p{Zl}\\p{Zp}]+");
    private final SystemMessage systemMessage;
    private final ObjectMapper mapper;
    private final ObjectReader jsonReader;
    private final ChatClient chatClient;
    private final ComponentQueryChannel componentQueries;
    private final WorldPlanModelSchema modelSchema;
    private final ResponseFormat responseFormat;
    private final boolean logModelOutput;

    AIWorldCommandPlanner(ChatClient chatClient, ObjectMapper mapper, ComponentQueryChannel componentQueries,
                          WorldPlanModelSchema modelSchema,
                          @Value("${world.logging.model-output-preview:false}") boolean logModelOutput) throws IOException {
        this.chatClient = chatClient;
        this.componentQueries = componentQueries;
        this.modelSchema = modelSchema;
        this.mapper = mapper;
        this.jsonReader = mapper.readerFor(JsonNode.class).with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
        this.responseFormat = ResponseFormat.builder().jsonSchema(modelSchema.json()).strict(true).build();
        this.logModelOutput = logModelOutput;
        var resource = new ClassPathResource("prompts/worid-SystemMessage.md");
        systemMessage = new SystemMessage(resource.getContentAsString(StandardCharsets.UTF_8));
    }

    @Override
    public Plan plan(WorldCommandRequest request, String connectionId) {
        var userMessage = WorldCommandTiming.measure("prompt", () -> new UserMessage(mapper.writeValueAsString(request)));
        var response = WorldCommandTiming.measure("chatClient", () -> callModel(request, connectionId, userMessage));
        return WorldCommandTiming.measure("modelReplyParse", () -> parseReply(response));
    }

    private ChatResponse callModel(WorldCommandRequest request, String connectionId, UserMessage userMessage) {
        var started = System.nanoTime();
        try {
            var prompt = chatClient.prompt().messages(systemMessage, userMessage)
                .options(OpenAiResponsesChatOptions.builder().responseFormat(responseFormat));
            if (connectionId != null && !connectionId.isBlank()) {
                prompt.tools(new ComponentDetailsTool(componentQueries, connectionId, request.worldRevision()));
            }
            return prompt.call().chatResponse();
        } catch (OpenAIException error) {
            LOG.warn("World plan chat client failed: elapsedMs={}, errorType={}, upstreamStatus={}",
                elapsedMillis(started), error.getClass().getSimpleName(),
                error instanceof OpenAIServiceException serviceError ? serviceError.statusCode() : null);
            throw new InvalidWorldCommandResponseException("世界指令模型服务暂时无法回答。");
        }
    }

    private Plan parseReply(ChatResponse response) {
        var generation = response == null ? null : response.getResult();
        String result = generation == null || generation.getOutput() == null ? null : generation.getOutput().getText();
        String finishReason = generation == null || generation.getMetadata() == null
            ? null : generation.getMetadata().getFinishReason();
        LOG.info("World plan model replied: finishReason={}, responseChars={}", finishReason, result == null ? 0 : result.length());
        if (result == null || result.isBlank()) {
            LOG.warn("World plan model returned no answer text");
            throw new InvalidWorldCommandResponseException("模型没有返回世界操作。");
        }

        String json = result.strip();
        var fence = JSON_FENCE.matcher(json);
        if (fence.matches()) {
            LOG.info("World plan reply normalized: removed one JSON code fence");
            json = fence.group(1);
        }

        try {
            JsonNode plan = jsonReader.readValue(json);
            modelSchema.validateAndRemoveOptionalNulls(plan);
            return mapper.treeToValue(plan, Plan.class);
        } catch (JacksonException error) {
            var location = error.getLocation();
            LOG.warn("World plan JSON parse failed: errorType={}, line={}, column={}, rootShape={}",
                error.getClass().getSimpleName(), location == null ? null : location.getLineNr(),
                location == null ? null : location.getColumnNr(), rootShape(json));
            logInvalidReply(result);
            throw new InvalidWorldCommandResponseException("模型返回的世界操作格式无效。");
        }
    }

    private static long elapsedMillis(long started) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
    }

    private static String rootShape(String text) {
        String root = text.stripLeading();
        if (root.startsWith("{")) return "object";
        if (root.startsWith("[")) return "array";
        if (root.startsWith("```")) return "code-fence";
        return "other";
    }

    private void logInvalidReply(String result) {
        if (!logModelOutput) return;
        String preview = CONTROL.matcher(TOKEN.matcher(result).replaceAll("[redacted]")).replaceAll(" ");
        int length = Math.min(1200, preview.length());
        LOG.warn("Invalid world plan reply preview: {}{}", preview.substring(0, length), length < preview.length() ? "…" : "");
    }
}
