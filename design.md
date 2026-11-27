# Corvane 视觉规格

## 风格

近黑炭灰色的运维台。界面壳体几乎不带品牌色，颜色只出现在数据上：冷是钢蓝，忙是翠绿到柠檬黄，故障是橙红。三维机房是画面主体，面板只是贴在四周的细线框。

壳体可以有一层很轻的磨砂。不要做成扫描线，或大面积发光玻璃。当前建议卡的旋转彩虹描边是唯一的霓虹例外。

## 原则

1. 壳体中性。顶栏、面板、树、决策卡共用同一组表面 token，靠 `border` 分隔，不靠大色块区分模块。
2. 颜色即数据。蓝、青、绿、黄、橙表示负载、温度、流体或告警。当前建议卡的「System recommendation」标签用 `primary`，描边沿整段热力轴旋转；确认对话框的图标也用 `primary`。
3. 数字先于标签。指标是 `foreground` 上的大数字，标签是 `muted-foreground`。
4. 机房压过装饰。网格、材质、热力色要能在缩小后仍读得出冷热，不要靠外发光撑场面。
5. 告警局部出现。故障用 `destructive` 的点和引出卡片，不把整块面板涂成红色或棕色。

## Design System

这一节是颜色、圆角和字体的唯一来源，遵循 [shadcn/ui Theming](https://ui.shadcn.com/docs/theming) 的 token 契约。`components.json` 里的 `baseColor` 只是 CLI 的起点；下面的值替换它，不回退到 Neutral 预设的白底浅色。

`tailwind.cssVariables` 保持 `true`。token 写在 `components.json` 指定的全局样式 `src/styles.css`。新颜色不另建样式文件。

### 契约

- 语义表面成对出现：底色 token 管表面，同名 `-foreground` 管这个表面上的文字和图标。`primary` 配 `primary-foreground`，不写 `primary-background`。
- 颜色值使用 OKLCH。界面组件写 `bg-primary`、`text-primary-foreground`，不写 hex、`bg-slate-*`、`text-emerald-*`。机房材质、管路和顶面用本文写明的 sRGB。
- 图表用 `chart-1` 到 `chart-5`。热力轴是额外的数据 token，只注册颜色，不配 foreground。会当成底色用的状态色才补 foreground。
- `:root` 和 `.dark` 写同一组夜班值。`html` 带 `dark`，并设置 `color-scheme: dark`。
- 每个颜色都在 `@theme inline` 里映射成 `--color-*`，Tailwind 才能生成对应的 utility。
- `--radius` 是圆角的唯一旋钮。`rounded-*` 用下面的倍率推导，不写死像素。
- 基础层统一边框和焦点：

```css
@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground;
  }
}
```

### 主题 token

壳体色从成片抽样后转成 OKLCH。色相仍在 248° 附近，保留炭黑里那一点冷灰，不压成纯灰。

| Token                                            | 值                                                          | 表面职责                                      |
| ------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------- |
| `background` / `foreground`                      | `oklch(0.185 0.008 248.247)` / `oklch(0.972 0.003 228.784)` | 页面底、机房视口、默认文字                    |
| `card` / `card-foreground`                       | `oklch(0.258 0.010 248.197)` / `oklch(0.972 0.003 228.784)` | 指标卡、决策卡、面板                          |
| `popover` / `popover-foreground`                 | `oklch(0.258 0.010 248.197)` / `oklch(0.972 0.003 228.784)` | Dialog、Sheet、菜单、结构浮层                 |
| `primary` / `primary-foreground`                 | `oklch(0.741 0.191 152.452)` / `oklch(0.223 0.040 163.357)` | 主按钮。填充小，字重 600                      |
| `secondary` / `secondary-foreground`             | `oklch(0.291 0.009 248.146)` / `oklch(0.883 0.006 239.830)` | 抬起一层的分段控件、计数胶囊                  |
| `muted` / `muted-foreground`                     | `oklch(0.215 0.010 248.289)` / `oklch(0.664 0.014 255.537)` | 时间轴沟、辅助说明、占位                      |
| `accent` / `accent-foreground`                   | `oklch(0.306 0.014 248.274)` / `oklch(0.972 0.003 228.784)` | 悬停、菜单高亮、选中行                        |
| `destructive`                                    | `oklch(0.716 0.187 44.170)`                                 | 严重告警、停泵设备、破坏性操作                |
| `border`                                         | `oklch(0.337 0.013 248.223)`                                | 1px 分隔和描边                                |
| `input`                                          | `oklch(0.375 0.017 248.289)`                                | 输入和 outline 控件的边，比 `border` 清楚一档 |
| `ring`                                           | `oklch(0.664 0.014 255.537)`                                | 焦点环，中性灰                                |
| `sidebar` / `sidebar-foreground`                 | 同 `card` / `foreground`                                    | 结构树表面                                    |
| `sidebar-primary` / `sidebar-primary-foreground` | 同 `primary` / `primary-foreground`                         | 树里的强调操作                                |
| `sidebar-accent` / `sidebar-accent-foreground`   | 同 `accent` / `accent-foreground`                           | 树的悬停和选中行                              |
| `sidebar-border`                                 | 同 `border`                                                 | 树内分隔                                      |
| `sidebar-ring`                                   | 同 `ring`                                                   | 树内焦点                                      |

`card` 和 `popover` 的实色相同。盖在场景上时用透明度区分：场景图例和场景工具用 `bg-card/60`，顶栏和右栏用 `bg-card/75`，菜单和结构面板用 `bg-popover/80`。通用对话框也是 `bg-popover/80`；决策确认框是 `bg-card/60`。`prefers-reduced-transparency: reduce` 时这些表面回到实色 `bg-card`。

状态色。`success` 是收敛过的状态点，`primary` 是按钮绿，两者分开。`nominal` 和 `warn-mark` 只做图例色块，不配 foreground。

| Token                            | 值                                                          | 职责             |
| -------------------------------- | ----------------------------------------------------------- | ---------------- |
| `success` / `success-foreground` | `oklch(0.740 0.074 165.908)` / `oklch(0.270 0.040 165.908)` | 正常状态点       |
| `warning` / `warning-foreground` | 同 `heat-5` / `oklch(0.300 0.070 105.689)`                  | 警告点、热点文字 |
| `nominal`                        | `oklch(0.715 0.010 242.894)`                                | 图例 Nominal     |
| `warn-mark`                      | `oklch(0.905 0.188 99.073)`                                 | 图例 Warning     |

### 数据色

热力轴从闲到忙。三维材质读这些值的 sRGB 等价色。

| Token    | OKLCH                        | sRGB      | 含义                        |
| -------- | ---------------------------- | --------- | --------------------------- |
| `heat-0` | `oklch(0.354 0.097 252.734)` | `#0c3c6c` | 闲置、无温度读数            |
| `heat-1` | `oklch(0.431 0.103 245.028)` | `#0c5484` | 低负载                      |
| `heat-2` | `oklch(0.742 0.156 235.107)` | `#0cb9ff` | 冷端。环路供液实际是 `#35b7ff` |
| `heat-3` | `oklch(0.741 0.191 152.452)` | `#0ccc6c` | 正常偏忙。与 `primary` 同值 |
| `heat-4` | `oklch(0.892 0.199 122.046)` | `#c6ef3a` | 升高                        |
| `heat-5` | `oklch(0.941 0.200 105.689)` | `#fff200` | 热点。与 `warning` 同值     |

图表只使用五个 `chart` token，并指向这条轴上的已有颜色：

| Token     | 指向          | 分类           |
| --------- | ------------- | -------------- |
| `chart-1` | `heat-2`      | 算力、冷流体   |
| `chart-2` | `heat-3`      | 能耗、正常偏忙 |
| `chart-3` | `heat-1`      | 低负载         |
| `chart-4` | `heat-4`      | 升高           |
| `chart-5` | `destructive` | 告警           |

推断范围沿用这条轴：推断已经出现、尚未保护时用 `heat-5` 虚线（`#fff200`），保护后用 `primary` 实线，并在同一范围罩一层透明的 `primary` 绿。三维地面上的环路标注在推断时用 `#e6c84a`。

### 半径

`--radius: 0.375rem`。倍率与当前 shadcn 主题一致：

| Utility       | 推导                        | 约合   |
| ------------- | --------------------------- | ------ |
| `rounded-sm`  | `calc(var(--radius) * 0.6)` | 3.6px  |
| `rounded-md`  | `calc(var(--radius) * 0.8)` | 4.8px  |
| `rounded-lg`  | `var(--radius)`             | 6px    |
| `rounded-xl`  | `calc(var(--radius) * 1.4)` | 8.4px  |
| `rounded-2xl` | `calc(var(--radius) * 1.8)` | 10.8px |
| `rounded-3xl` | `calc(var(--radius) * 2.2)` | 13.2px |
| `rounded-4xl` | `calc(var(--radius) * 2.6)` | 15.6px |

通用按钮和芯片用 `rounded-md`。输入和选择器用 `rounded-lg`。顶栏的模式切换、Structure 按钮用 `rounded-xl`。通用面板用 `rounded-lg`。Dialog、Sheet、Popover、结构浮层、当前建议卡和场景图例用 `rounded-xl`。头像和机柜标注用 `rounded-full`。

### 字体

界面正文用 SF Pro，和 Cursor 用量页同一套：`"SF Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`。不打包字体文件，本机用系统里的 SF Pro。数字用 `font-sans` 加 `tabular-nums`。`font-mono` 只留给时间戳、设备 ID 和坐标。

| 角色         | Utility                                                              |
| ------------ | -------------------------------------------------------------------- |
| 产品名       | 14px `font-semibold`，字距 `0.02em`                                  |
| 顶栏标题     | `text-sm font-semibold tracking-tight`                               |
| 对话框标题、建议标题、右栏读数 | 22px `font-semibold tracking-tight`；读数加 `tabular-nums` |
| 分区标题     | 14px，字重 560；决策栏小节标题 15px `font-semibold`                  |
| 标签         | `text-xs text-muted-foreground`                                      |
| 顶栏时间     | `font-mono` 22px `font-medium tabular-nums`，颜色 `foreground`       |
| 轴、设备 ID  | `font-mono text-xs`；时间轴刻度是 10px、字重 400                     |

字重以 400、500、600 为主。证据里的数字用 650，事实说明用 520，Structure 按钮用 540，分区标题和结构树标题用 560。决策栏页签选中时是 `text-foreground` 加 2px `foreground` 下划线，未选中是 `text-muted-foreground`。顶栏没有选中下划线。

### 注册

`:root` 与 `.dark` 内容相同，这里只写一次。

```css
@custom-variant dark (&:is(.dark *));

:root,
.dark {
  --radius: 0.375rem;
  --background: oklch(0.185 0.008 248.247);
  --foreground: oklch(0.972 0.003 228.784);
  --card: oklch(0.258 0.01 248.197);
  --card-foreground: oklch(0.972 0.003 228.784);
  --popover: oklch(0.258 0.01 248.197);
  --popover-foreground: oklch(0.972 0.003 228.784);
  --primary: oklch(0.741 0.191 152.452);
  --primary-foreground: oklch(0.223 0.04 163.357);
  --secondary: oklch(0.291 0.009 248.146);
  --secondary-foreground: oklch(0.883 0.006 239.83);
  --muted: oklch(0.215 0.01 248.289);
  --muted-foreground: oklch(0.664 0.014 255.537);
  --accent: oklch(0.306 0.014 248.274);
  --accent-foreground: oklch(0.972 0.003 228.784);
  --destructive: oklch(0.716 0.187 44.17);
  --border: oklch(0.337 0.013 248.223);
  --input: oklch(0.375 0.017 248.289);
  --ring: oklch(0.664 0.014 255.537);
  --heat-0: oklch(0.354 0.097 252.734);
  --heat-1: oklch(0.431 0.103 245.028);
  --heat-2: oklch(0.742 0.156 235.107);
  --heat-3: var(--primary);
  --heat-4: oklch(0.892 0.199 122.046);
  --heat-5: oklch(0.941 0.2 105.689);
  --chart-1: var(--heat-2);
  --chart-2: var(--heat-3);
  --chart-3: var(--heat-1);
  --chart-4: var(--heat-4);
  --chart-5: var(--destructive);
  --success: oklch(0.74 0.074 165.908);
  --success-foreground: oklch(0.27 0.04 165.908);
  --warning: var(--heat-5);
  --warning-foreground: oklch(0.3 0.07 105.689);
  --nominal: oklch(0.715 0.01 242.894);
  --warn-mark: oklch(0.905 0.188 99.073);
  --sidebar: var(--card);
  --sidebar-foreground: var(--foreground);
  --sidebar-primary: var(--primary);
  --sidebar-primary-foreground: var(--primary-foreground);
  --sidebar-accent: var(--accent);
  --sidebar-accent-foreground: var(--accent-foreground);
  --sidebar-border: var(--border);
  --sidebar-ring: var(--ring);
}

@theme inline {
  --font-sans: "SF Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, monospace;
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-heat-0: var(--heat-0);
  --color-heat-1: var(--heat-1);
  --color-heat-2: var(--heat-2);
  --color-heat-3: var(--heat-3);
  --color-heat-4: var(--heat-4);
  --color-heat-5: var(--heat-5);
  --color-success: var(--success);
  --color-success-foreground: var(--success-foreground);
  --color-warning: var(--warning);
  --color-warning-foreground: var(--warning-foreground);
  --color-nominal: var(--nominal);
  --color-warn-mark: var(--warn-mark);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
  --blur-glass: 18px;
  --shadow-glass:
    inset 0 1px 0 oklch(1 0 0 / 16%), 0 10px 28px oklch(0 0 0 / 28%);
  --shadow-float: 0 8px 24px oklch(0 0 0 / 40%);
  --shadow-dialog:
    inset 0 1px 0 oklch(1 0 0 / 16%), 0 20px 80px oklch(0 0 0 / 67%);
}
```

磨砂表面使用 `backdrop-blur-glass` 和 `backdrop-saturate-150`。顶栏和时间轴不加投影。场景图例和场景工具用 `shadow-float`。Structure 按钮的投影是 `0 10px 28px oklch(0 0 0 / 28%)`。这三处都没有 `shadow-glass` 的顶部内高光。通用对话框用 `shadow-glass`。决策确认框用 `shadow-dialog`。机房视口保持不透明的 `bg-background`，不参与模糊。按下、悬停和状态底用这些 token 混合，仍写在 `src/styles.css`。

### 使用规则

1. 组件消费语义 utility：`bg-background`、`text-foreground`、`bg-card`、`text-card-foreground`、`bg-primary`、`text-primary-foreground`、`bg-secondary`、`text-muted-foreground`、`bg-accent`、`text-destructive`、`border-border`、`ring-ring`。
2. 改外观的顺序是：组件自带 variant，然后是语义 token，然后才是在 `src/styles.css` 增加 token。`className` 只放布局，例如宽度、间距和对齐。
3. 主操作是 Button 的 `default` variant。`outline` 和 `secondary` 目前是同一套透明描边。低强调是 `ghost`。播放保持 `outline`。破坏性操作是 `destructive`。
4. 告警行用 `text-destructive` 和 `bg-destructive` 的小圆点。警告用 `text-warning` 或 `bg-warning` 的小点。严重级别用 Badge 的 variant，配 `text-warning` 或 `text-destructive`。
5. 条件类名用 `@/lib/utils` 的 `cn()`。
6. 间距用 `flex` 加 `gap-*`。宽高相等时用 `size-*`。单行截断用 `truncate`。
7. 对话框遮罩的层级是 50，对话框内容是 51。菜单、提示和坐标提示是 80。
8. 新增颜色同时写进 `:root` 和 `.dark`，并在 `@theme inline` 注册。能做底色的 token 要有 foreground。

### 旧变量对照

旧名字不进入 Design System。过渡期可以让它们指向新 token，新样式直接读新名字。

| 旧变量           | 新 token               |
| ---------------- | ---------------------- |
| `--bg`           | `background`           |
| `--canvas`       | `muted`                |
| `--panel`        | `card`                 |
| `--panel-2`      | `secondary`            |
| `--line`         | `border`               |
| `--text`         | `foreground`           |
| `--text-dim`     | `secondary-foreground` |
| `--muted`        | `muted-foreground`     |
| `--faint`        | `muted-foreground`     |
| `--alarm`        | `destructive`          |
| `--mint`         | `primary`              |
| `--glass`        | `bg-card/60`           |
| `--glass-strong` | `bg-popover/80`        |
| `--glass-edge`   | `border`               |

旧的 `--muted` 是文字色，对应 `muted-foreground`。shadcn 的 `muted` 是表面色，对应原来的 `--canvas`。

## 布局与表面

成片是「顶栏 + 中央场景 + 右栏 + 底栏」。结构树浮在场景左上，决策栏在右侧，时间轴贴底。当前工作台不显示指标条。

- 顶栏高 56px，底边 1px `border`，背景 `bg-card/75`，模糊和饱和与右栏相同，无投影。标题 14px `font-semibold`。系统时间 22px、字重 500 的等宽数字，颜色 `foreground`。
- 结构树是场景左上的浮层，`rounded-xl`，表面 `bg-popover/80`。悬停、选中，以及选中后再悬停，都用 `bg-accent`。顶栏模式开关的按下态也是 `accent`。选中行左侧 2px `primary`。
- 右栏 `bg-card/75`，左边 1px `border`，分区用 `border`。读数 22px `font-semibold`。页签选中是 2px `foreground` 下划线。当前建议卡 `rounded-xl`，「System recommendation」一行用 `primary`，标题 22px `foreground`；描边是沿 `heat-1`、`heat-2`、`heat-3`、`heat-4`、`heat-5`、`destructive` 旋转的 1px 彩虹。较早的建议没有这圈彩虹，文字用次级色。
- 时间轴贴底，顶边 1px `border`，背景 `bg-card/60`，无投影。曲线区高 116px。事件点：其余 `heat-1`，操作 `heat-2`，建议 `heat-3`，警告 `heat-5`，严重 `destructive`。
- 分隔靠 `border`。场景图例用 `shadow-float`。机柜标注不加面板投影。

## 机房

视口是近黑的深灰，没有底座。地面比纯黑略亮。无限网格比地面稍亮，线条偏淡，并在视野边缘淡出。模型是哑光灰，光照偏软、明暗差很小，几乎没有金属高光。热力色只落在机柜顶面，其余颜色留给水路、停泵和保护罩。

机柜：

- 外壳是哑光中灰 `#8a9096`，边角干净，不做成亮金属。没有温度读数，或峰值还低于 86°C 时，顶面用略亮的 `#9ea4a9`。低于警告线的读数不上绿色。
- 峰值达到 86°C 起，只有顶面跟着热力轴走。86°C 起是 Warning，91°C 起是 Critical。三维警告顶面用 `#ffe000`，避免色调映射把亮黄拉成草绿，并带一点自发光，避免被哑光光照压成暗金。三维严重顶面用 `#e5484d`。降级视图的警告顶面用 `#fff200`，严重顶面同样是 `#e5484d`。侧面保持中灰。界面上的严重点、严重徽章仍用 `destructive`；警告点仍用 `heat-5`。推断虚线用 `heat-5` `#fff200`。
- 前门是深色槽位，十层、每层三块，能看出是成组的 GPU。不画螺丝、触点，也不加玻璃。
- 每台机柜在朝向默认镜头的门面上沿有一块铭牌，紧挨顶盖下沿，写机柜编号，例如 `R21`。深灰底、字重 normal 的浅色等宽字，不跟温度变色，也不随 Labels 开关收起。镜头的水平转动停在门面这一侧，到不了背面，编号不会转出视野。俯仰范围不变。
- 缩小后先看见顶面色块。门上沿的编号用来对上机柜，槽仍是重复的纹理。

流体：

水路用颜色区分流向。进水是冷端，出水带着热量。停泵后环路长管保持灰色，不涂成告警色。降级视图里泵口那截短管会变成 `#e5484d`。

- 环路供液用 `#35b7ff`。出水、回液用暖色 `#ff6a3c`。这是回水的角色色，表示这路带走热量。演练没有供回液温度测点，不要把它读成某一度的实测水温，也不要把它当成告警红。
- 泵停之后，只有这一路失去流动：流动动画停止，供液收成 `#4a555c`，回液收成 `#5a453e`。其余仍在运行的环路保持蓝进、暖出。
- 三维泵体保持哑光灰。故障留在泵体上，用 `#e5484d`。运行时的状态灯是 `#3ddc84`。停泵管路保持无流动的灰色。
- 降级视图里，运行中的泵体是 `#0c5484`，泵口短管是 `#0cb9ff`。停泵后泵体和这截短管都是 `#e5484d`。环路长管仍按上面的灰。
- 管线细、实、少高光。

逻辑视图如果以后要做，用半透明柱体，自下而上从 `heat-0` 过渡到 `heat-5`。

标注是胶囊：`rounded-full`，底色 `background`，描边是 18% 的 `foreground`，主文字是 `foreground`、12px、字重 600。引出线 1px。严重点用 `destructive`，警告点用 `warning`，保护用 `primary`，常态点用 `heat-2`。Critical 的副文用 `destructive`。收成顶面旁的温度标记时，数字用该档的点色。选中时描边和引出线改为 `foreground`。机柜卡跟着当前播放头出现：峰值达到 86°C 才挂上，文字用该柜此刻最热的 GPU、档位和温度。同一台机柜里有多张 GPU 达到 86°C 时仍只有一张卡，高度不变。卡片按最高一级显示最热的那张 GPU 和它的温度，其余用一行短句汇总，例如 `Critical · 18 more`。温度相同的，先出现的那条告警排在前面。回到 86°C 以下或这条读数出现之前，卡撤下。同一排超过四台时，每台只在顶面旁标出温度，短线连到标记，挤不下时错开一行。点开某一台，仍是这一张短卡，只补上最热 GPU 和那行汇总。单台机柜和泵的选中框用 `foreground` 线框。选中整条环路时不画线框：这一排保持当前亮度，其余环路的机柜、管路和泵略微压暗。保护框用 `primary`。保护生效时，框内加一层透明绿罩，罩住这一排机柜；机柜本身不改色，热力仍只在顶面，透过罩子能看见。

图例放在场景右下，`bg-card/60`、`rounded-xl`，投影 `shadow-float`。标题 14px、字重 600，色块行 13px。Nominal 用 `nominal`，Warning 用 `warn-mark`，Critical 用 `destructive`。推断范围出现时加一行 `heat-5` 虚线，文案 Potential impact；确认保护后这一行改成 `heat-3` 实线，文案 Protecting。

## 图表

- 面积图使用 `chart-1` 或 `chart-2`，填充约 12%，轴文字用 `text-muted-foreground`。
- 柱图一种数据一种 `chart` 色：算力 `chart-1`，能耗 `chart-2`，告警 `chart-5`。
- 仪表用细弧，轨道用 `input`，进度沿热力轴。
- 网格线 1px，透明度低。

## 动效

只保留有含义的变化。

- 播放头移动，温度色变化，大约 200–400ms，缓出。
- 故障还在时，泵体保持 `#e5484d`。状态灯和泵周红晕按大约 2.4 秒呼吸。标注卡上的红点单独闪，大约每秒一次。点保持原来的大小和 `destructive`，亮起时只在点周围带大约 4px 红晕，暗下去仍能看见。管路保持停流的灰色，不加红色流动，也不做扩散环。
- 机柜峰值从警告跨过 91°C 时，顶面大约 300ms 从 `#ffe000` 缓到 `#e5484d`。红顶不循环。
- `prefers-reduced-motion: reduce` 时停掉呼吸和标注红点的闪动。颜色直接落到结果：红泵、红顶和 Stopped 都还在。

## 应用到现有界面

| 区域         | 现在                   | 改成                                                                 |
| ------------ | ---------------------- | -------------------------------------------------------------------- |
| 页面底、顶栏 | 蓝黑壳体               | 页面 `background`；顶栏 `card/75` 磨砂，高 56px，无投影              |
| 指标卡       | 四张渐变色卡           | 当前工作台不显示                                                     |
| 左树         | 绿色选中、棕色故障行   | 场景浮层，`accent` 选中行，左侧 2px `primary`，故障只用 `destructive` 点 |
| 机房         | 灰蓝机柜、青绿色顶     | 哑光中灰；警告顶 `#ffe000`，严重顶 `#e5484d`，无限网格地面           |
| 决策栏       | 薄荷绿左边条、紫色推断 | `card/75`；主按钮 `primary`；当前建议有热力轴彩虹描边                |
| 时间轴       | 绿色播放块、彩色事件点 | `card/60`，顶边 1px，事件点用 `heat` 和 `destructive`                |
| 对话框       | 大圆角、偏蓝的面板     | `rounded-xl`；通用框 `popover/80`，决策确认框 `card/60`，描边 `border` |

信息架构、文案和仿真逻辑不动。
