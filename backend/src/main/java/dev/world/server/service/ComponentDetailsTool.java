package dev.world.server.service;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

public record ComponentDetailsTool(ComponentQueryChannel channel, String connectionId, long worldRevision) {
    @Tool(name = "get_object_details",
        description = "按当前场景中的实例 ID 查询组件的实时属性、变换、模型定义和动画。天空和地形也使用此工具。仅当 status 为 found 时使用详情。")
    public ComponentQueryChannel.Result getObjectDetails(@ToolParam(description = "场景中已有的组件实例 ID") String instanceId) {
        return channel.query(connectionId, worldRevision, instanceId);
    }
}
