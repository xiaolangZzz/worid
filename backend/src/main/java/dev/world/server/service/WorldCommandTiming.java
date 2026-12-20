package dev.world.server.service;

import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationHandler;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.metadata.EmptyUsage;
import org.springframework.ai.chat.observation.ChatModelObservationContext;

public final class WorldCommandTiming implements AutoCloseable {
    private static final Logger LOG = LoggerFactory.getLogger(WorldCommandTiming.class);
    private static final ThreadLocal<WorldCommandTiming> CURRENT = new ThreadLocal<>();
    private final long started = System.nanoTime();
    private final Map<String, Long> elapsed = new LinkedHashMap<>();
    private int modelCalls;
    private int measuredTokenRounds;
    private long tokenTotal;
    private int browserQueries;
    private int cacheHits;
    private Integer operationCount;
    private String failedStage;

    public static WorldCommandTiming start() {
        var timing = new WorldCommandTiming();
        CURRENT.set(timing);
        return timing;
    }

    public static <T> T measure(String stage, Supplier<T> action) {
        var timing = CURRENT.get();
        if (timing == null) return action.get();
        long start = System.nanoTime();
        try {
            return action.get();
        } catch (RuntimeException error) {
            if (timing.failedStage == null) timing.failedStage = stage;
            throw error;
        } finally {
            timing.record(stage, start);
        }
    }

    public static void run(String stage, Runnable action) {
        measure(stage, () -> {
            action.run();
            return null;
        });
    }

    static ComponentQueryChannel.Result detailQuery(String source, long started, ComponentQueryChannel.Result result) {
        var timing = CURRENT.get();
        if (timing != null) {
            if ("browser".equals(source)) {
                timing.browserQueries++;
                timing.record("browserDetails", started);
            } else if ("cache".equals(source)) {
                timing.cacheHits++;
                timing.record("cachedDetails", started);
            }
            LOG.info("World component detail: source={}, status={}, elapsedMs={}", source, result.status(), msSince(started));
        }
        return result;
    }

    public static ObservationHandler<ChatModelObservationContext> modelObserver() {
        return new ObservationHandler<>() {
            @Override
            public boolean supportsContext(Observation.Context context) {
                return context instanceof ChatModelObservationContext;
            }

            @Override
            public void onStart(ChatModelObservationContext context) {
                var timing = CURRENT.get();
                if (timing != null) context.put(ModelCall.class, new ModelCall(timing, System.nanoTime()));
            }

            @Override
            public void onStop(ChatModelObservationContext context) {
                ModelCall call = context.get(ModelCall.class);
                if (call == null) return;
                var response = context.getResponse();
                var usage = response == null ? null : response.getMetadata().getUsage();
                Integer tokens = usage == null || usage instanceof EmptyUsage ? null : usage.getTotalTokens();
                if (tokens != null && tokens >= 0) {
                    call.timing.measuredTokenRounds++;
                    call.timing.tokenTotal += tokens;
                }
                call.timing.record("model", call.started);
                LOG.info("World model round: round={}, outcome={}, elapsedMs={}, tokens={}", ++call.timing.modelCalls,
                    context.getError() == null ? "ok" : "failed", msSince(call.started), tokens);
            }
        };
    }

    public static Long totalTokens() {
        var timing = CURRENT.get();
        return timing != null && timing.modelCalls > 0 && timing.measuredTokenRounds == timing.modelCalls
            ? timing.tokenTotal : null;
    }

    static void repairing() {
        var timing = CURRENT.get();
        if (timing != null) {
            LOG.info("World plan correction requested: failedStage={}", timing.failedStage);
            timing.failedStage = null;
        }
    }

    public void completed(int count) {
        operationCount = count;
    }

    @Override
    public void close() {
        CURRENT.remove();
        if (elapsed.containsKey("chatClient")) {
            long other = elapsed.get("chatClient") - elapsed.getOrDefault("model", 0L)
                - elapsed.getOrDefault("browserDetails", 0L) - elapsed.getOrDefault("cachedDetails", 0L);
            elapsed.put("chatClientOther", Math.max(0, other));
        }
        var slowestStage = elapsed.entrySet().stream()
            .filter(stage -> !stage.getKey().equals("planning") && !stage.getKey().equals("chatClient"))
            .max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(null);
        var stagesMs = new LinkedHashMap<String, Long>();
        elapsed.forEach((stage, nanos) -> stagesMs.put(stage, TimeUnit.NANOSECONDS.toMillis(nanos)));
        LOG.info("World command timing: outcome={}, totalMs={}, slowestStage={}, failedStage={}, modelCalls={}, browserQueries={}, cacheHits={}, operationCount={}, stagesMs={}",
            operationCount == null ? "failed" : "ok", msSince(started), slowestStage, failedStage, modelCalls, browserQueries,
            cacheHits, operationCount, stagesMs);
    }

    private void record(String stage, long start) {
        elapsed.merge(stage, System.nanoTime() - start, Long::sum);
    }

    private static long msSince(long start) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start);
    }

    private record ModelCall(WorldCommandTiming timing, long started) {}
}
