# 给生成组件的 AI · worid 组件协议 v1

根据我接下来描述的物体，生成一个 worid 可加载的 3D 组件。最终只输出一个合法 JSON 对象。使用双引号，省去注释、尾逗号、Markdown 代码围栏及解释文字。

## 整体结构

- `version` 固定为 `1`。`id` 是定义的稳定标识，建议使用小写英文字母和连字符。`name` 是简短的可读名称。
- `model` 使用 `{ "type": "primitives", "root": { ... } }`。在 `root` 中描述一个模型及其部件。世界位置由加载方设置，组件数据中的坐标均相对于父节点。
- `animations` 可省略或为数组。运行器默认播放第一段动画。需要同时发生的动作应放在同一个片段内，用多条轨道表示。
- `collision` 可省略，默认 `false`。设为 `true` 时，组件的世界轴对齐包围盒会阻挡移动，顶部可供落脚。隐藏组件时停用其碰撞。
- `forward` 可省略。填写 `"+x"`、`"-x"`、`"+z"` 或 `"-z"` 来声明模型在组件局部坐标中的正面。附身后发生水平移动时，物体会绕世界 Y 轴转向实际移动方向。若转向会撞进障碍物，则等到有空间时再转。省略此字段会关闭移动转向。
- `sound` 可省略。填写时需要 `src`，取 `assets/sounds/` 里已有的文件名，例如 `sheep.wav`。文件名可使用英文字母、数字、下划线和连字符，必须由字母或数字开头，扩展名为 `.wav`、`.mp3` 或 `.ogg`。可选的 `volume` 为 0 到 1，默认 0.6。可选的 `range` 为 1 到 100 米，默认 12，镜头进入范围后播放带空间衰减的声音。可选的 `interval` 为 1 到 120 秒，默认 10，控制两次播放的最短间隔。
- 采用简洁的 Low Poly 风格。Y 轴向上，正面朝 +Z，地面物体底部放在局部 `y = 0`，水平上尽量围绕原点居中。位置和模型尺寸以米为单位。

## 模型节点

| 字段 | 格式 |
|---|---|
| `id` | 必填，非空字符串，在这一整棵模型树中唯一 |
| `children` | 可选，子节点数组 |
| `transform` | 可选对象。`position` 和 `rotation` 使用三个数值的数组。旋转单位为弧度。`scale` 可用一个数值或三个数值的数组 |
| `geometry` | 可选对象。用 `{ "type": "box" }` 等写法指定形状，无几何体的节点可作为分组或旋转轴心 |
| `material` | 有几何体时可用。支持 `color`、`emissive` 和 `emissiveIntensity`。两个颜色字段使用 `"#RRGGBB"`，强度使用数值 |
| `castShadow`、`receiveShadow` | 可选布尔值，默认均为 `true` |

可用几何体及其未缩放尺寸如下。

| `geometry.type` | 未缩放尺寸 |
|---|---|
| `box` | 1 × 1 × 1 |
| `icosahedron` | 半径 1。可选 `detail` 为 0、1 或 2 |
| `cylinder` | 半径 1，高度 1 |
| `cone` | 半径 1，高度 1 |

请用节点的 `transform.scale` 调整尺寸。需要转动的部件可放在分组节点下，把分组原点放到旋转轴心。只使用表中字段和内置几何体。

## 动画

每个片段包含 `name`、正数秒数 `duration`、布尔值 `loop` 和至少一条 `tracks`。片段名称在组件内唯一。

每条轨道都需要 `target`、`property`、`axis` 和 `type`。其中 `target` 必须是模型节点 ID，`property` 为 `position`、`rotation` 或 `scale`，`axis` 为 `x`、`y` 或 `z`。同一片段中，一个目标的同一个属性轴只允许一条轨道。

- `type: "keyframes"` 需要 `keys`，格式为 `[[秒数, 数值], ...]`。时间从 0 到 `duration` 内严格递增，键之间线性插值。
- `type: "sine"` 需要 `amplitude` 和正数秒数 `period`。可选 `phase` 为弧度，可选 `offset` 为正弦中心值。相位默认为 0，中心值对位置和旋转默认为 0，对缩放默认为 1。
- `scope` 可选，取 `"model"` 或 `"part"`。前者表示整模型轨道，手动移动和跳跃期间回到模型初始值，停下后恢复播放。后者表示翅膀、腿等部件轨道，移动期间继续播放。省略时，根节点及其包住整个模型的单子节点链上的位置和旋转轨道视为整模型轨道。复杂层级可显式填写 `scope`。
- 位置和旋转的动画值加到节点初始值上，缩放的动画值乘以节点初始值。循环动画到时长末尾回到开头，单次动画停在末帧。

## 合法示例

下面是一个漂浮并旋转的发光晶体。请按我指定的物体设计自己的形状和动作。

```json
{
  "version": 1,
  "id": "floating-crystal",
  "name": "漂浮晶体",
  "model": {
    "type": "primitives",
    "root": {
      "id": "base",
      "children": [
        {
          "id": "pedestal",
          "geometry": { "type": "cylinder" },
          "material": { "color": "#696985" },
          "transform": { "position": [0, 0.2, 0], "scale": [0.55, 0.4, 0.55] }
        },
        {
          "id": "crystal",
          "geometry": { "type": "icosahedron", "detail": 0 },
          "material": { "color": "#71DFC6", "emissive": "#287A69", "emissiveIntensity": 0.3 },
          "transform": { "position": [0, 1.25, 0], "scale": [0.3, 0.55, 0.3] }
        }
      ]
    }
  },
  "animations": [
    {
      "name": "idle",
      "duration": 4,
      "loop": true,
      "tracks": [
        {
          "target": "crystal", "property": "position", "axis": "y",
          "type": "sine", "amplitude": 0.15, "period": 4
        },
        {
          "target": "crystal", "property": "rotation", "axis": "y",
          "type": "keyframes", "keys": [[0, 0], [4, 6.283185307179586]]
        }
      ]
    }
  ]
}
```
