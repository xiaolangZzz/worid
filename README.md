# worid

worid 是一个可以用自然语言改变场景的 3D 沙盒。你可以探索低多边形牧野，附身到场景中的物体上移动，也可以输入「在这里添加一只羊」，让 AI 把指令转换成世界操作。前端使用 Three.js，后端使用 Java、Spring Boot 和 Spring AI。

## 快速开始

准备 Java 17、Maven 和 DeepSeek API key。浏览器需要支持 WebGL 2、ES 模块导入映射和 JSON 模块。项目内置 Three.js r187 和 GLTFLoader，第三方许可见 [Three.js LICENSE](vendor/three/LICENSE)。

```powershell
git clone https://github.com/xiaolangZzz/worid.git
cd worid
mvn -f backend/pom.xml package
```

在项目根目录创建 `.env`，把示例值替换成你的 API key。`.env` 由 Git 忽略，后端启动时读取它。部署时也可以直接设置 `WORLD_AI_API_KEY` 环境变量。

```dotenv
WORLD_AI_API_KEY=your_deepseek_api_key_here
```

从项目根目录启动 Spring Boot，然后打开 [http://127.0.0.1:8765/](http://127.0.0.1:8765/) 。

```powershell
java -jar backend/target/worid-server-0.1.0.jar
```

## 操作方式

拖动鼠标、触屏滑动或用方向键环顾四周。双击物体可附体，附体后用 WASD 移动、空格跳跃，按 Q 在第一人称和第三人称跟随视角之间切换。按 Home 可解除附体并回到初始位置。按 F 或点击右上角的按钮切换全屏。左侧操作指南可点击 × 关闭。

在支持 Document Picture-in-Picture 的桌面浏览器中，通过 localhost 或 HTTPS 打开页面，点击右上角「置顶小窗」可将当前场景移到浮在其他窗口上方的小窗。点击「移回主页面」或关闭小窗即可返回。独占全屏应用可能遮挡浮窗。

点击物体时显示金色标记和描边，点击地面时用青色标记锁定施法焦点。两个标记可以同时存在。在底部输入魔法咒语，或点击麦克风使用支持 Web Speech API 的浏览器识别普通话。识别结果可以编辑，按回车施法。请求、响应和操作说明见 [世界指令协议](WORLD-COMMAND-PROTOCOL.md)。

## 共享世界资源

现有世界记录保留在 [assets/world/changes.json](assets/world/changes.json)。新变动按顺序写入前端目录的 `assets/world/batches/`，每条成功提交的指令生成一个 JSON 文件。已打开的页面约每 2 秒检查一次批次数，只读取新增文件。新页面按顺序恢复已有记录，浏览器只负责读取和渲染。

前端静态服务器与 Java 分开启动时，使用同一份前端目录。通过 `--world.frontend-root=<前端目录绝对路径>` 指定 Java 写入的目录，保留该目录即可在服务重启后恢复世界。控制台临时创建的对象仅用于本页调试。

浏览器每 0.5 秒通过位置接口上报当前镜头位置和附身移动的物体位置，并读取其他页面提交的物体位置。位置接口的数据保存在当前后端进程中，服务重启后从已保存的世界指令恢复。接口格式见 [位置同步](WORLD-COMMAND-PROTOCOL.md#位置同步)。

## Spring AI 配置

页面通过 `POST /api/world/commands` 发送用户指令和场景快照，由 AI 规划世界操作。`POST /api/aiTest` 是独立的模型连通性测试接口。

`application.yml` 配置 DeepSeek 服务地址和默认模型。后端通过 `WORLD_AI_API_KEY` 读取密钥，模型可通过 `WORLD_AI_MODEL` 覆盖。

世界指令使用 DeepSeek Responses API 的严格结构化输出。`WorldPlanModelSchema` 从业务响应 Schema 提取 `message` 与 `operations`，保留类型和递归引用，把模型未填写的可选字段表示为 `null`。解析后先验证模型结构，再移除这些空字段，由现有响应 Schema 和浏览器校验数值范围、条件规则与场景引用。

模型输出格式有误或计划未通过校验时，服务端会把原始请求、完整模型输出和校验原因交给模型修正一次。修正后的计划重新通过整套校验后才会写入世界。应用层保留完整的模型输入和输出，消费统计包含修正轮次。

## 世界指令日志

从项目根目录启动时，后端日志写入 `logs/worid.log`，单文件最多 10 MB 并自动轮转。可用 `WORLD_LOG_FILE` 指定文件路径。指令最终失败时，输入框上方显示「咒语释放失败」，与成功提示一样在 1 秒后消失。浏览器控制台记录请求 ID，可用它查询模型调用耗时、响应长度、结束原因和校验诊断。

在 IDEA 控制台搜索 `World command timing` 可以看到每条指令的后端总耗时及阶段耗时，单位为毫秒。`slowestStage` 标出耗时最多的阶段，`failedStage` 标出失败位置。`model` 累计模型服务来回和 SDK 处理时间，每轮另有一条 `World model round`。`browserDetails` 是通过 WebSocket 查询详情的耗时，缓存命中会单独记录。`browserValidation`、`responseSchema` 和 `worldFileWrite` 分别记录浏览器校验、服务端 Schema 校验和静态资源写入。`planning` 和 `chatClient` 包含内部子阶段，汇总时无需重复相加。`chatClientOther` 估算客户端编排的其余耗时。未执行的阶段不会出现在日志中。

浏览器开发者工具的 Console 也有同名日志，用同一个 `requestId` 对照，可以看到发送前场景快照、同步通道、HTTP 等待和收到响应后读取世界资源的耗时。

需要查看解析失败的回复片段时，可以临时设置 `WORLD_LOG_MODEL_OUTPUT_PREVIEW=true` 后启动服务。默认只记录诊断信息。启用后，解析失败的日志最多附带 1200 字符的单行预览。

## 代码入口

后端 Java 包位于 `backend/src/main/java/dev/world/server`。启动类在根包，配置文件和响应 JSON Schema 在 `backend/src/main/resources`。

| 后端包 | 职责 |
| --- | --- |
| `controller` | 接收 HTTP 请求，执行请求参数校验，映射 HTTP 状态 |
| `service` | 编排世界指令并定义规划接口 |
| `service.impl` | 实现 AI 世界指令规划器 |
| `dto` | 世界指令请求和响应 |
| `validation`、`exception` | 校验响应 JSON Schema，表示协议校验异常 |
| `config` | 配置实时组件的静态资源映射 |

- [src/main.js](src/main.js) 初始化渲染器、摄像机和交互。
- [src/meadow.js](src/meadow.js) 布置测试场景，配置光照、物体位置和朝向。
- [src/models.js](src/models.js) 构建松树、木屋、围栏和岩石等静态模型。
- [src/landscape.js](src/landscape.js) 生成地形、小径、山体和天空。
- [src/world.js](src/world.js) 管理场景中的 Three.js 对象，并提供原有的 GLB 加载入口。
- [src/components](src/components) 校验和构建组件，管理实例生命周期，并执行动画轨道。
- [assets/components](assets/components) 包含羊、云和风车的组件 JSON。羊和云随牧野加载，风车用于验证动态加载。

## 实时加载项目里的组件

[组件生成协议](COMPONENT-PROTOCOL.md) 可以直接发给其他 AI。收到 JSON 后，将它保存到 [assets/components/generated](assets/components/generated)，再把实例登记到同目录的 [manifest.json](assets/components/generated/manifest.json)。页面约每 2 秒读取一次清单，更新时沿用当前场景和视角。

```json
{
  "components": [
    {
      "id": "crystal-1",
      "file": "floating-crystal.json",
      "revision": 1,
      "position": [0.5, 0, -7],
      "scale": 1
    }
  ]
}
```

先写组件文件，再写清单。更新同一文件时递增 `revision`，页面会替换当中的同 ID 实例。新定义校验失败时，画面保留之前的实例。删除清单条目会卸载对应实例。通过不同的 `id` 可以把同一文件放入世界多次。

清单中的文件名相对于 `generated` 目录。实例选项沿用 `runtime.add`，含世界位置、朝向、缩放和起始动画。

## 在控制台直接加载组件

打开牧野后，在浏览器开发者工具的控制台运行下面的示例。两架风车来自同一份 JSON，起始动画时间不同。

```js
const { runtime } = await import("./src/main.js");
const { groundHeight } = await import("./src/landscape.js");
const response = await fetch("./assets/components/windmill.json");
if (!response.ok) throw new Error("组件读取失败");
const windmill = await response.json();

runtime.add(windmill, { id: "mill-a", position: [0.5, groundHeight(0.5, -8), -8] });
runtime.add(windmill, { id: "mill-b", position: [4, groundHeight(4, -11), -11], startTime: 1.25 });
runtime.setTransform("mill-b", { position: [3, groundHeight(3, -11), -11], scale: 0.85 });
```

确认画面出现两架风车后，可以单独移除其中一架。

```js
runtime.remove("mill-a");
```

### 组件协议 v1

- 定义包含 `version: 1`、`id`、`name`、`model` 和可选的 `animations`、`collision`、`sound`、`forward`。定义 ID 表示类型，实例 ID 在当前世界内唯一。羊会在镜头靠近时发出有距离衰减的叫声。声明了 `forward` 的物体在附身移动时会朝向移动方向。
- 基础模型使用 `model: { type: "primitives", root: ... }`。节点需要唯一的 `id`，通过 `children` 嵌套。节点可设置 `transform`、`geometry`、`material`、`castShadow` 和 `receiveShadow`。
- `geometry.type` 支持 `box`、`icosahedron`、`cylinder`、`cone`。可用 `transform.scale` 设置尺寸，二十面体可用 `geometry.detail` 设置细分。材质可指定十六进制 `color`、`emissive` 和数值 `emissiveIntensity`。
- 动画片段用 `name`、`duration`、`loop` 和 `tracks` 描述。每条轨道用 `target` 引用节点 ID，用 `property` 指定 `position`、`rotation` 或 `scale`，用 `axis` 选择 `x`、`y` 或 `z`。片段时长、关键帧时间和周期以秒为单位，旋转和相位以弧度为单位。
- `type: "keyframes"` 使用按时间递增的 `keys: [[时间, 数值], ...]`，键之间线性插值。`type: "sine"` 使用 `amplitude`、`period` 和可选的 `phase`、`offset`。位置、旋转轨道以节点初始值为基准做加法，缩放轨道以初始缩放为基准做乘法。正弦轨道的默认偏移量对缩放为 1，其余为 0。循环片段回到起点，单次片段停在末帧。

### 实例接口

- `runtime.add(definition, options)` 创建实例。选项包含 `id`、`position`、`rotation`、`scale`，也可用 `animation` 选择片段、`startTime` 设置起始秒数、`autoplay` 控制是否自动播放。默认选择第一段动画并播放。
- `runtime.get(id)` 返回实例。实例持有定义快照、Three.js 根对象 `object` 和动画状态 `animation`。无动画时该状态为 `null`。
- `runtime.setTransform(id, transform)` 修改世界变换，位置和旋转是三元素数组，缩放可用单值或三元素数组。动画目标位于其内层，依然各自推进。
- `runtime.remove(id)` 移除实例并释放它持有的几何体、材质。现有 `world.remove(id)` 移除组件时也会执行这一步。
- `runtime.update(deltaTime)` 在现有渲染循环中统一调用，时间单位为秒。

组件创建前会校验节点 ID、动画目标和字段。模型来源预留了 `model: { type: "glb", url: "..." }`，后续可接入组件加载器。现有 `world.loadGLB(id, url, options)` 仍可用于直接挂载 GLB 模型。
