# worid 世界指令协议 v1

浏览器统一调用 `POST /api/world/commands`。请求提供用户意图和交互上下文，响应提供可按顺序应用的世界操作。组件定义仍使用独立的 [组件协议](COMPONENT-PROTOCOL.md)，在创建或替换组件时作为操作里的 `definition`。

## 请求

```json
{
  "protocolVersion": 1,
  "requestId": "c63b93ba-834a-4668-ab58-6a1bca818574",
  "worldRevision": 3,
  "instruction": "移动选中物体",
  "context": {
    "pointer": {
      "x": 650, "y": 510, "viewportWidth": 1440, "viewportHeight": 900,
      "ndcX": -0.0972, "ndcY": -0.1333,
      "hitObjectId": null,
      "hitPoint": null,
      "groundPoint": { "x": 1.8, "y": 0.05, "z": -7.2 }
    },
    "selection": {
      "id": "sheep-1", "name": "草原羊",
      "position": { "x": 1.97, "y": 0.04, "z": -5.5 },
      "rotation": { "x": 0, "y": -0.38, "z": 0 },
      "scale": { "x": 1.05, "y": 1.05, "z": 1.05 }
    },
    "camera": {
      "position": { "x": 0, "y": 1.68, "z": 0 },
      "direction": { "x": 0, "y": -0.0384, "z": -0.9993 },
      "fovDegrees": 58
    },
    "scene": {
      "name": "晴空牧野",
      "totalObjects": 1,
      "objects": [
        {
          "id": "sheep-1", "name": "草原羊", "kind": "component", "definitionId": "sheep",
          "position": { "x": 1.97, "y": 0.04, "z": -5.5 },
          "bounds": {
            "min": { "x": 1.4, "y": 0.04, "z": -6.2 },
            "max": { "x": 2.6, "y": 1.25, "z": -4.6 }
          },
          "relativeToCamera": { "right": 2, "up": -0.83, "forward": 5.43 },
          "visible": true, "inView": true, "transformable": true
        }
      ],
      "terrain": {
        "id": "meadow",
        "bounds": { "min": { "x": -200, "y": -0.9, "z": -200 }, "max": { "x": 200, "y": 15, "z": 200 } }
      },
      "sky": { "id": "sky", "horizon": "#d5e7ee", "blue": "#69ade3", "zenith": "#3b81c3" }
    }
  }
}
```

`context.pointer.groundPoint` 是用户点击地面时锁定的世界坐标。屏幕字段记录同一次点击时相对于画布左上角的 CSS 像素和归一化坐标，移动鼠标和镜头都不会改变已锁定的焦点。未设置焦点时，`groundPoint` 为 `null`。选中物体通过 `context.selection` 独立传送，`hitPoint` 和 `hitObjectId` 保留为兼容字段。

### 场景快照

worid 在整个运行会话中只维护一个 Three.js 场景。换场景时，先清空其中的物体和环境组件，再在同一个场景实例里重新搭建。

`context.scene` 在发送时从当前 Three.js 场景采样，包含运行中添加、移动、替换或隐藏的物体。规划器可以用中文名或组件定义识别对象，再用实例 `id` 生成操作。木屋对应的 `object.update.objectId` 就是快照提供的实例 ID。

- `position` 是世界坐标下的实例原点。`bounds` 是采样时刻模型在世界坐标中的占用范围，含部件动画的影响。数值以米为单位，保留两位小数。
- `relativeToCamera` 以模型包围盒中心为参考，正值分别表示屏幕右侧、上方和镜头前方。`inView` 表示该物体的包围盒与当前视锥相交。遮挡仍由渲染决定。
- `transformable` 表示目标可使用 `object.update`。地形和天空各有专用操作。
- 摘要最多传当前场景中的 256 个物体，优先保留选中的目标，再按视野和距离排列。`totalObjects` 是采样前的物体总数，地形和天空单独记录。可用 `objects.length` 与 `totalObjects` 判断摘要列表是否完整。
- 后端通过 `request.context().scene()` 把快照交给规划器。早期客户端可以省略 `scene`。

## 响应

```json
{
  "protocolVersion": 1,
  "requestId": "c63b93ba-834a-4668-ab58-6a1bca818574",
  "baseRevision": 3,
  "message": "已移动选中物体。",
  "totalTokens": 1356,
  "operations": [
    {
      "type": "object.update",
      "objectId": "sheep-1",
      "transform": { "position": [3.22, 0.04, -5.5] }
    }
  ]
}
```

`totalTokens` 是模型服务为此次指令报告的所有模型轮次的 token 总和，包含输入和输出，也包含工具调用之后的模型轮次。任一轮未提供用量时返回 `null`。该字段由后端填充，组件和操作协议无需提供。

| 操作类型 | 字段与效果 |
| --- | --- |
| `component.create` | `instanceId`、`definition`、`transform`。创建组件，启用定义中的碰撞和声音，并播放默认动画。 |
| `component.replace` | `instanceId`、`definition`。替换已有组件的模型、动画、碰撞和声音，继承外层世界变换。 |
| `object.update` | `objectId` 加 `transform` 或 `visible`。修改已有物体的位置、转角、缩放或可见状态。 |
| `terrain.update` | `center: [x, z]`、`radius`、`heightDelta`。以米为单位修改局部网格高程，附着的路径和物体跟随地表。 |
| `sky.update` | 至少一个 `horizon`、`blue`、`zenith`。使用 `#RRGGBB` 修改天空渐变。 |

`transform` 中的位置和旋转用三元素数组，旋转单位为弧度，缩放可用单值或三元素数组。服务端使用 Bean Validation 检查请求，通过 [JSON Schema](backend/src/main/resources/schema/world-command-response.schema.json) 约束响应结构。浏览器在执行前校验所有操作的类型、参数与对象引用，以及组件定义的节点和轨道。

模型输出解析失败、响应 Schema 校验失败或浏览器拒绝计划时，服务端会附上完整原始输出和校验诊断，请模型修正一次。修正版重新进行解析、Schema 和场景校验后才可写入共享批次。场景版本冲突和浏览器校验通道不可用时按冲突返回。模型返回的用量包含修正轮次。

### 位置同步

每个页面约每 0.5 秒调用 `POST /api/world/positions`，使用页面独立的 `clientId` 和递增的 `sequence`。空闲时发送镜头位置和空的 `objects`。附身移动时，`objects` 按实例 ID 提交最新位置。随地形移动的物体可附带 `heightAboveGround`，其余物体使用 `null`。为启用移动转向的物体提交可选的 `rotations`，按实例 ID 记录 `x`、`y`、`z` 欧拉角，单位为弧度。

```json
{
  "clientId": "0123456789abcdef0123456789abcdef",
  "sequence": 4,
  "batchCount": 12,
  "camera": { "x": 2, "y": 2.1, "z": -5.5 },
  "objects": {
    "sheep-1": { "position": { "x": 2, "y": 0.1, "z": -5.5 }, "heightAboveGround": 0 }
  },
  "rotations": {
    "sheep-1": { "x": 0, "y": 1.5708, "z": 0 }
  }
}
```

响应包含 `batchCount`、`accepted`、按页面 ID 索引的 `cameras` 以及按实例 ID 索引的 `objects` 和 `rotations`。只有客户端已应用当前世界批次时才提交物体的位置和朝向。多个页面同时移动一个物体时以最近被接收的上报为准。世界指令显式设置位置或旋转时，会清除相应的位置或旋转覆盖。页面可调用 `GET /api/world/positions` 查看当前状态，超过 30 秒未上报的镜头会被移除。位置和朝向数据保存在后端进程内，已有世界指令继续通过共享批次持久化。

## 后续扩展设计草案

以下字段和操作名称用于约定扩展方向，当前 `v1` 的可执行操作以上表为准。上线新操作时，前后端需要同时支持其校验和执行，再向 AI 声明对应能力。旧客户端继续使用已支持的操作。

### 实例标识

- 现有 `context.scene.objects[].id` 已是当前世界内的唯一实例标识。`selection.id`、`pointer.hitObjectId`、操作目标和详情查询统一引用它。`definitionId` 标识共享模型定义，例如 `sheep-1` 和 `sheep-2` 可以共用 `sheep` 定义。
- 实例移动、隐藏、改属性或替换模型时沿用原 ID。复制时生成新 ID。后续持久化时，ID 随实例保存，删除的 ID 在同一个世界内保留失效记录，避免旧指令误修改后创建的实例。
- 当前物体摘要上限为 256 项，`totalObjects` 可以判断列表是否完整。后续可为 `scene` 增加轻量 `objectIds` 索引，携带全部物体实例 ID，详细字段仍由快照和工具按需获取。规模超过单次请求能容纳的范围时，可按同一世界版本分页获取索引。地形、天空仍通过各自的 `id` 定位。
- 组件内部部件的 ID 只在所属组件内使用。查询或修改某个部件时，同时传实例 ID 和部件 ID。

### 操作预留

| 操作 | 拟用字段与行为 |
| --- | --- |
| `object.delete` | `objectId` 指向现有实例。删除实例时同步清理选中状态、动画和该实例持有的资源。 |
| `object.update` 扩展 | 在现有 `transform`、`visible` 之外，预留 `properties` 用于更新白名单内的对象或部件属性，例如材质颜色、动画参数和物体标签。未提供的属性沿用原值，改动作用于当前实例。 |
| `object.copy` | `sourceId` 指向原实例，`instanceId` 指定新实例，可给出 `transform`。新实例继承原对象的当前属性，实例级变更各自保存。 |
| `world.clear` | 清空当前场景中的全部物体和环境组件，包括地形、天空。换场景时先应用清理，再向同一个场景实例添加新组件。清理需同步更新实际对象来源，避免热加载把已删除的实例重新挂载。 |

这些操作继续使用现有 `requestId`、`baseRevision` 和 `operations`。删除与清理会影响后续引用，整批校验需按执行顺序检查目标。复制和清理可用请求 ID 处理重试，避免重复应用同一操作。

### 组件详情查询

普通物体、天空和地形都按组件实例 ID 查询。浏览器端已经提供 `getObjectDetails(instanceId)`。结果包含实例标识、类别、变换、包围盒、可见性和当前属性，具备组件定义的实例还包含定义及动画状态。实例不存在时返回 `null`。

```js
const { getObjectDetails } = await import("./src/main.js");
getObjectDetails("sheep-1");
getObjectDetails("sky");
getObjectDetails("meadow");
```

天空是 ID 为 `sky` 的环境组件。它的 `properties` 包含 `horizon`、`blue`、`zenith`，对应当前天空渐变的地平线、蓝天和天顶颜色。地形是 ID 为 `meadow` 的环境组件，当前详情通过 `bounds` 给出占用范围及最低和最高高度。

后端 Tool Calling 工具 `get_object_details` 接收 `instanceId`。浏览器通过同源 WebSocket `/api/world/component-query` 建立查询通道，提交世界指令时通过 `X-Component-Connection` 请求头绑定当前页面的连接。后端按该连接和实例 ID 查找内存缓存，未命中时按需向浏览器查询。

页面实际修改场景后，只通过 WebSocket 同步受影响的已缓存实例。删除实例会移除缓存项，断开连接会释放该页面的缓存。发送下一条指令前，页面等待后端确认已收到之前的变更。正在播放动画的实例每次查询都读取实时状态。缓存通过上述变更同步保持最新，缓存键只使用连接和实例 ID。

工具返回 `status`、`worldRevision` 和 `details`。只有 `found` 带组件详情。找不到目标返回 `not_found`，世界版本变化返回 `scene_changed`。连接不可用或超过 5 秒未应答时，分别返回 `unavailable` 或 `timeout`。

## 开发联调

- `AIWorldCommandPlanner` 用 Spring AI 调用模型，配置来自 `application.yml`。系统提示词来自 [worid-SystemMessage.md](backend/src/main/resources/prompts/worid-SystemMessage.md)，用户消息是整个世界指令请求的 JSON。模型输出 `message` 和 `operations`，服务端补齐协议版本、请求 ID 和世界版本。
- 世界指令请求通过 `X-World-Change-Count` 携带页面已应用的变动批次数。服务端通过现有 WebSocket 请求页面校验计划，通过后发布新的静态文件 `assets/world/batches/<序号>.json`。原有的 `assets/world/changes.json` 仍用于恢复历史批次。页面通过 `GET /api/world/commands` 读取当前的 `batchCount`，再获取缺少的静态文件。若规划期间已有其他页面写入，服务端返回 HTTP 409，页面同步后可以重试。
- Java 服务同源提供静态页面和 API。项目目录下的 `assets/components/generated` 由实时加载功能继续读取。用其他工作目录启动时可传入 `--world.frontend-root=<项目根目录>` 指向实时组件目录所在项目。
