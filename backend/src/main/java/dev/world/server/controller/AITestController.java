package dev.world.server.controller;

import com.openai.errors.OpenAIException;
import dev.world.server.dto.AITestRequest;
import dev.world.server.dto.AITestResponse;
import jakarta.validation.Valid;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class AITestController {
    private final ChatClient chatClient;

    AITestController(ChatClient chatClient) {
        this.chatClient = chatClient;
    }

    @RequestMapping(path = "/api/aiTest", method = { RequestMethod.GET, RequestMethod.POST })
    AITestResponse aiTest(@Valid @RequestBody AITestRequest request) {
        String answer;
        try {
            answer = chatClient.prompt().user(request.instruction()).call().content();
        } catch (OpenAIException error) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 模型服务暂时无法回答，请稍后再试。");
        }
        if (answer == null || answer.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 没有返回回答内容。");
        }
        return new AITestResponse(answer);
    }
}
