# AGENTS.md

> Corvane Command Center 的仓库级协作说明。开始前阅读本文件和任务相关资料，检查现有实现及工作区状态。发现需求、业务场景资料或现有行为之间有实质冲突时，先核实受影响的路径，必要时向用户确认范围。

## 1. 项目速览

- Corvane 是源自真实业务场景的英文桌面运维决策工作台，支持 Data Hall A 夜班事故回放、告警关联、证据核查和处置决策。
- 使用 Node.js 22.12+ 或 Node.js 24、npm 和 `package-lock.json`。技术栈为 React 19、TypeScript strict、Vite 7、Tailwind CSS 4、shadcn 风格的 Radix UI 组件、Zustand、Three.js、React Three Fiber 和 Drei。

## 2. 硬性规则

1. 告警读取遵守截止时刻的信息边界。机房热力、泵状态、推断范围和保护标记用 `visibleAlerts(simTime)` 与 `viewAt(simTime)`。决策侧栏、告警宽表、时间轴曲线和事件、Action log 用 `visibleAlerts(coveredTime)`。机房上的告警计数与宽表相同，按系统时间。时间戳等于截止时刻的记录可见。`visibleAlerts` 缓存并冻结可见快照，调用方按只读数据使用，需要可变列表时先复制。
2. 保留 `supplied` 和 `generated` 的告警来源标记。Loop 3 的制冷问题是有证据支持的推断，300 张 GPU 是潜在暴露范围。交换机信号的位置和与 Loop 3 的关联均待确认，告警位置为 `Location unconfirmed`。不单列 Assumptions，也不把这两条端口错误写进决策依据。
3. 升级保护须经确认后，由 `useSimulation` 更新状态和行动日志。观察由运维人员在系统外执行，界面不提供观察动作。当前实现将处置结果记录在本地浏览器会话中。
4. 保持 TypeScript strict。新增代码使用明确的 prop 和数据类型，未知输入用 `unknown` 并收窄。禁止用 `any` 或 `@ts-ignore` 掩盖问题。
5. 优先复用已有依赖和组件。新增、升级或替换依赖须有任务依据，并同步更新 `package-lock.json`。
6. 禁止硬编码密钥，禁止提交 `.env*`、`node_modules/`、`dist/`、`.DS_Store` 或本地日志。

## 3. 常用命令

```sh
npm ci           # 按锁文件安装依赖
npm run dev      # 本地开发，打开 Vite 输出的地址
npm run build    # TypeScript 类型检查（tsc --noEmit）和 Vite 构建
npm run preview  # 本地预览构建产物，先运行 build
npm run format   # 用 Prettier 格式化仓库
```

当前 `package.json` 提供 `dev`、`build`、`preview`、`format` 四个脚本。改动代码后运行 `npm run build`，涉及界面或行为时补做对应的浏览器验收。

## 4. 目录与职责

| 路径 | 职责 |
| --- | --- |
| `src/main.tsx`、`src/App.tsx` | React 入口和工作台装配。`App` 协调播放计时、跨区域资产选中和检查面板。 |
| `src/simulation.ts` | 回放时钟、Zustand 状态、回放和回退、决策与行动记录，以及可见告警和证据推导。 |
| `src/mock/generateAlerts.ts` | 业务场景资料提供的六条告警和固定种子的生成器。默认共 340 条，按时间排序。 |
| `src/components/` | 顶栏、机房容器、拓扑树、时间轴和告警表。 |
| `src/components/ui/`、`src/lib/utils.ts` | 通用 Radix UI 封装和 `cn()`。业务交互放到使用它们的组件中。 |
| `src/decision/` | 决策侧栏。Overview 页放决策卡、系统建议和 Action log。尚无可见告警时不显示 Alert Events。P3 停泵后，Overview 显示当前建议对应的 Evidence，不显示 Alert Events；确认保护后仍保留这份 Evidence，顶部仍显示 Loop 3 cooling 的流量、温度和停泵时间。系统建议固定在概览顶部，不随下方内容滚动，确认保护后仍保留。Evidence 只列支撑当前建议的告警：Inspect P3 只列停泵；Check Loop 3 cooling 加上该机柜的温度上报；Protect Loop 3 只保留停泵和两条不同位置的温度上报。出现第一条 GPU 温度上报后，读数改为 Reported GPU peak，并在 Inspect P3 上叠加 Check Loop 3 cooling。第二条不同位置的温度上报形成 Loop 3 判断后，再叠加 Protect Loop 3；较早的建议留在后面，最新一张带 Review & protect Loop 3 与 Notify Facilities，不提供系统内观察。确认保护后不显示决策依据。交换机端口错误留在 All alerts 和时间轴，位置为 `Location unconfirmed`，不写入决策依据。All alerts 页放截至当前系统时间的全部告警，筛选条随侧栏宽度折行，表格图标打开宽表。确认对话框与局部样式在同目录，样式文件是 `decision.css`。 |
| `src/hall/` | `HallView3D` 封装 WebGL 场景 `HallScene` 与交互式等距 SVG 降级视图 `HallPlan`。`layout.ts` 共享视图参数、机柜布局、温度色和相机计算。设备几何和纹理在 `equipment.ts`、`artwork.ts`，局部样式在 `hall.css`。 |
| `src/styles.css`、`public/` | 全局样式、主题变量和静态资产。 |

跨面板共享的选中状态沿用 `App` 的 `selection` / `onSelect`。回放时钟和会话动作沿用 `useSimulation`。展开、对话框和视角等局部交互由所属组件管理。

## 5. 事故回放与渲染约定

- 时间以当天零点起算的秒数存储，显示复用 `formatTime()`。顶栏系统时间从 `2026-11-27 02:39:55` 起按真实秒速前进，不读取回放倍速。进入系统后时间轴跟随该系统时间记录设备情况，不必点击播放；记录持续到 `02:52:00`。把播放头拖回过去不会暂停系统时间，曲线和告警继续按系统时间写入。时间轴默认显示 10 分钟，播放头靠近右侧并留出余量；流量和温度共用左轴，告警用右轴，纵轴范围随当前窗口里的数值变化。全天刻度上拖动播放头或上方时间刻度，会进入已经记录的时段，播放头可以停在这些历史时刻；放大后拖动时间刻度可继续查看更早的时间。双击范围读数回到全天。Play 只把播放头按所选倍速追上当前系统时间，默认 `30×`。倍速在 Play 开始后才可选、才生效，暂停或跟上系统时间后恢复为不可用。使用 `simulation.ts` 内的时间常量。时间轴展示截至当前系统时间可见的源告警、系统建议、已执行的操作，以及 02:52:00 的记录结束节点。系统建议在证据出现时标出：停泵为 Inspect P3，第一条温度上报为 Check Loop 3 cooling，第二条不同位置的温度上报为 Protect Loop 3。生成告警进入告警列表、时间轴，以及播放头时刻的热力。
- 回到某个已发生的时间点时，通过 `seek()` 移动播放头。机房拓扑按该时刻重建：热力、泵状态、推断范围和保护标记都跟播放头，不跟系统时间。系统时间、决策面板、已发生的告警、曲线和行动记录继续保留。重开回放会清除行动记录。
- 拓扑为四组制冷环路、40 个机柜、1,200 张 GPU。保持 `P3 → Loop 3 → R21–R30` 的映射和资产 ID 一致。实色热力来自播放头当时可见的 GPU 温度告警，虚线表示推断的暴露范围。保护标记只在播放头到达保护动作之后出现。
- 修改机房时核对 `HallScene` 和 `HallPlan` 的选择、状态、图层及相机控件。共享逻辑优先放在 `layout.ts`，保留 WebGL 失败时的降级路径和 3D 场景的实例化设备渲染。

## 6. 编码与组件模式

- 参考 `src/components/Timeline.tsx` 的类型化回调与播放控件，以及 `src/decision/DecisionPanel.tsx` 的 `KnownFactsPanel` 和确认对话框。新增业务组件用函数组件、明确的 props 和具名导出，沿用所在目录的导入风格。
- 展示组件接收已经筛选或派生的数据，通过回调触发交互。纯派生逻辑优先复用 `src/simulation.ts`。按钮、选择器和对话框优先复用 `src/components/ui/`，条件类名使用 `cn()`。
- 英文界面保留操作语义和资产命名。为图标按钮提供可访问名称，保留键盘操作、焦点可见和对话框关闭后的焦点返回。
- Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.
- 视觉修改先读 `design.md`，再核对 `src/styles.css` 里的实际变量；两处冲突时以样式文件为准。保持中性深色壳体和 3D 机房的视觉优先级，用数据色表达温度、流体、告警和推断。优先使用组件 variant 和现有样式变量。新增或迁移主题 token 时，在 `src/styles.css` 集中处理，先确认所用语义类已注册。严重色和警告色的浅底用 `color-mix(in srgb, …)` 与 `card` 混合，不要改回 `oklch` 混合。涉及动效和浮层时检查减少动态效果和减少透明度的样式。

展示组件示例，计数和打开告警表的回调由上层提供。

```tsx
import { Button } from '@/components/ui/button'

type AlertsTableButtonProps = {
  count: number
  onOpen: () => void
}

export function AlertsTableButton({ count, onOpen }: AlertsTableButtonProps) {
  return (
    <Button type="button" variant="outline" onClick={onOpen}>
      Alerts table ({count})
    </Button>
  )
}
```

## 7. 工作流程与验收

1. 开始前看 `git status --short`，阅读相关资料，从正常入口追踪现有行为。保留用户已有改动，将修改限制在本次任务范围内。
2. 按改动范围从 `npm run dev` 启动的页面走查。只改文档时，核对文件路径、命令和描述的行为。
   - 回放和截止时间。首次打开顶栏从 `2026-11-27 02:39:55` 按真实秒速前进，不必按播放。拖回播放头后系统时间继续记录，机房拓扑回到播放头时刻。Play 把播放头追到当前系统时间。顶栏时间不随倍速变化。记录到 `02:52:00`。
   - 资产与证据。模型和拓扑树同步选中资产。宽表列出截至当前系统时间的全部告警，不按选中资产收窄。P3 停泵后，Overview 的 Evidence 列出支撑当前建议的告警。
   - 操作与回退。取消确认时状态和行动日志保持原样。确认保护后出现保护状态和时间轴事件。生成告警从 `02:44:31` 开始。回到早期节点和重开时检查状态与行动日志。
   - 渲染与键盘。涉及机房时同时检查 WebGL 和降级视图。涉及交互时检查焦点顺序、操作和返回焦点。
3. 交付时说明改动、实际执行的验证和未验证事项。保护工作区，涉及提交、推送或改写历史时按用户的明确授权执行。

## 8. 关键资料

- [`README.md`](README.md) 提供本地运行方式和事故处置流程的走查步骤。
- [`design.md`](design.md) 定义视觉方向、主题 token、排版、机房热力和动效。处理样式前同时核对 `src/styles.css` 中的实际变量和组件 variant。当前 `destructive` 是 `oklch(0.626 0.193 23.026)`，顶栏和决策侧栏用 `--glass-chrome`（`card` 的 92%）。`design.md` 里这两处仍是橙色 `oklch(0.716 0.187 44.170)` 和 `bg-card/75`，数值以样式文件为准。
- [`01-documents/Design-Engineer-EN-v1.1.pdf`](01-documents/Design-Engineer-EN-v1.1.pdf) 记录业务场景和初始告警。修改初始告警、事故时间、处置流程或场景假设前，先对照这份资料与 `src/mock/generateAlerts.ts`。
