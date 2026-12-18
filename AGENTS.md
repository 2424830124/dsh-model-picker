# AGENTS.md

给 AI agent 和人类贡献者的仓库说明。**动手前先读这一页**，里面的坑都是踩过的。

用户视角的说明在 [README.md](README.md)。

## 这是什么

`@huai_xin/dsh-model-picker` 是 DSH（DeepSeek Harness）的一个插件：把输入框的模型选择控件
（槽位 `conversation.input.model`）换成一个可搜索、按 provider 分组的列表，并把思考档位拆成
独立控件。

**它只换 UI，不碰数据层。** 会话目录、模型目录缓存、失效刷新、选择 RPC——全部是官方
`ui-model-selection` 的实现，本插件通过 `modelDirectories` 服务读取。

## 目录与分层

```
src/
  client.js          入口：模块注册 + 插件对象 + 槽位注册
  core/
    rank.js          搜索排序：官方 rankByName 的 vendored 副本
    order.js         供应商卡片顺序：官方 orderModelProviders 的 vendored 副本
    cards.js         卡片视图模型：cardsFor(groups, query) 分组/标题/小节名/排序/搜索
    effort.js        档位规则：tierFor / exhaustFor / positionOf / particleCount / hasTrail
    selection.js     选择规则：modelKeyOf / isSwappingModel / resolveEffort / effortLabelOf / failureOf
    submission.js    提交流程：load/select 标记、模型/档位提交、成功与失败状态
  ui/
    ModelPicker.js   组件：触发器 + 模型面板 + 档位面板 + 失败提示框 + 卡片正文派发（#body / #head）
    CardShell.js     卡片外壳与 section 块：卡根/卡头/折叠/箭头/body（纯函数，无 hook）
    EffortSlider.js  档位滑杆渲染（自绘轨道 + 隐藏的原生 range input）
    exhaust.js       排气粒子与拖尾的固定表（EMIT / TRAIL，手写数据）
    anchor.js        浮层定位：以触发器为中心夹进视口/滚动容器，几何是纯函数
    Chevron.js       展开箭头
    CaptionMark.js   档位标题的矢量字（仅中文）
    caption-glyphs.js 矢量字轮廓数据
    dict.js          中英字典
    observe.js       共享钩子：useSnapshot / useLocale（locale 回退链只此一份）
    fold.js          折叠集合：读写 localStorage、容忍垃圾、搜索强制展开
    styles.js        样式表（仅 --dsw-* 主题令牌）
shared/diagnostics.js 浏览器与宿主共用的脱敏规则（必须随包发布）
scripts/build.mjs    零依赖打包器：bundle() 按依赖顺序拼接源码 → client.js，含源码护栏
test/unit/build.mjs  构建器单测：原生语法校验（含解构）与导入转换
client.js            **构建产物，勿手改**
test/unit/client.mjs 离线单测（自带迷你 React，无依赖）
test/unit/cards.mjs  纯函数单测：卡片视图模型，不渲染
test/unit/observe.mjs 钩子单测：订阅生命周期与 locale 回退（假 React）
test/unit/fold.mjs   折叠单测：读取/容忍/上限/持久化/搜索展开（假 storage）
test/unit/anchor.mjs 定位单测：几何夹取、面板实时尺寸变化、关闭清理（假 DOM）
test/unit/effort.mjs 档位单测：配色边界、排气曲线、位置、粒子数、表格不变量
test/unit/selection.mjs 选择单测：模型键、忙碌判定、档位继承/兜底、乐观档位、失败文案
test/unit/submission.mjs 提交流程：动作标记、Host 结果透传、成功/失败与乐观档位回滚
test/unit/cardshell.mjs 外壳单测：卡根/头部/折叠/搜索态/卡头附件/section 空态
test/unit/modules.mjs 源码冒烟：每个 src 模块按 ESM 单独 import，并渲染一次滑杆
docs/*.png           README 的预览截图（深色 / 浅色）
index.js             宿主半边：只提供诊断路由 /model-picker/client-log
```

`docs/` 里的图片被 README 引用，所以 `package.json` 的 `files` 必须列出 `docs/*.png`，
否则 npm 包页面上图片是坏的（README 进了包、图片没进）。加新截图时两处一起改。

## 构建：为什么必须有这一步

**Client 模块加载器给每个包只有一个浏览器入口**（`exports["./client"]`），并以 classic script
执行，**不会在运行时解析插件的 ESM 依赖图**。所以源码拆开维护、构建时拼接成单文件。

打包器只做四件事：深度优先收集本地 `./x.js` 依赖、剥掉 `import`/`export` 语法、按依赖顺序拼接、
再整体包进一个 IIFE。不做 tree-shaking，也不解析裸模块——遇到裸 import 直接报错（宿主模块必须从
factory 的 `require` 取）。

```sh
pnpm build    # 重新生成 client.js
pnpm test     # 构建 + 离线单测
```

单测会校验产物是否由当前源码构建：每个 src/ 与 shared/ 模块在产物里有路径标记，且产物不得
旧于任何源文件。**改完 src/ 忘记构建，测试会红**——这是故意的。

**拼接会掩盖漏掉的 import，所以另有一道源码冒烟**（`test/unit/modules.mjs`）：所有模块共用
一个 IIFE 作用域，`EffortSlider` 用了 `tierFor` 却只 import 了另外四个 helper，产物照跑、整套
单测全绿，只有把源码当 ESM 加载才会炸。这个测试把 `src/` 每个模块单独 `import` 一遍，并用假
React 从**源码**渲染一次滑杆。新增模块会被自动覆盖；但只有渲染才走到的名字仍要靠它兜住，
别把「产物全绿」当成「源码能独立加载」。

护栏在**写文件之前**跑：BOM、CSS 注释嵌套/未闭合、样式表模板里的反引号、花括号配平，任何一条
不过就直接抛错退出，磁盘上的 `client.js` 保持上一版可用的内容。所以"构建失败"不会把宿主搞白屏。
（这条是踩过之后加的：早期先写后校验，一个注释里的反引号把整个 bundle 写坏了，宿主启动即报
`SyntaxError`。）

**CSS 注释里不要写反引号。** 样式表是模板字面量，注释里的反引号会提前闭合它；护栏会拦，但别浪费
一次构建。

**所有模块共用一个作用域，而这个作用域是 IIFE 的，不是页面的。** 产物形状是
`(() => { ...各模块... })()`；`factory(require)` 里只有入口对象，模块并不在 factory 内部。必须
包这一层：loader 以 **classic script** 执行产物，顶层 `const` 会落进页面的全局词法作用域，于是

- 别的插件包只要声明了同名顶层变量（`CSS`、`SLOT`、`report` 这种名字），后加载的那个整包解析
  失败；
- 宿主对同一个 entry 再执行一次（重新装配插件表、reload）会抛
  `Identifier '…' has already been declared`，注册不上去，插件就"凭空消失"。

这不是理论风险：2026-10-24 的宿主日志里 `CAPTION_VIEWBOX` 重复声明刷了 169 次，而磁盘上的产物
一直是干净的——纯粹是顶层 `const` 的锅。IIFE 加进去之后，16:22 那次重新装配走完了完整链路
（`client.js 已执行` → `factory` → `apply` → `槽位回调`），此后再没出现过。
`test/unit/client.mjs` 里有一条 `vm` 双执行断言盯着它；注意它**不能**用 `import()` 写——ESM 给
文件模块作用域、还按 URL 缓存，两个问题都会被藏起来。

包了 IIFE **不等于幂等**：重复执行现在能过解析，但 loader 仍会拒绝同一个 id 的第二次 `load()`
（原文 "duplicate factory registration … (bundle executed twice without invalidate?)"）。真出现
那句时去查宿主有没有先 invalidate，别在本仓库里找。

Node 原生语法校验仍会拦"两个模块声明同名顶层变量"，并把出错行映射到源码模块；那是**构建坏了**，和上面这条运行时重复
执行长得像、成因相反。

写文件走临时文件 + `rename`（同一卷上原子替换）：宿主每次加载页面都直接读磁盘上的 `client.js`，
非原子写会让某个窗口读到半截文件。

## 不能违反的不变量

### 1. 不要复制官方 bundle，要复用它的服务

这是本仓库最重要的一条，**踩过两次**。

官方的 `ui-model-selection` 里有 `ctx.plugin(ModelDirectoryResolver)`，会注册
`modelDirectories` 服务。如果把整个 bundle 复制一份：

- 两个 `ModelDirectoryResolver` 抢同一个服务名
- 官方插件卡在 `loading`，报 `web boot: 1 entry did not activate`
- **整个渲染进程启动失败**，诊断包里 `pluginIds` 指向 `@deepseek-ai/dsh-client-ui-model-selection`

正确做法是只注册槽位、复用官方已注册的服务：

```js
ctx.inject(['slots', MODEL_DIRECTORIES], (scope) => {
  const models = scope.get(MODEL_DIRECTORIES)   // 官方那份
  scope.slots.register({ ... }, MyComponent)
})
```

**绝不** `ctx.provide('modelDirectories', ...)`——单测里有一条断言专门盯着这个。

### 2. 只声明 `provider-card` 一个子槽位，官方那三个一律不碰

**子槽位声明是按 key 独占的**（`slots.register` 看到 `options.children` 里已有声明就直接抛
`slot "…" is already declared (by …)`，异常从槽位回调逃出去，整条注册丢失、列表只剩分组标题）。
这一条**踩过**，别改回去。

官方 `ui-model-selection` 已经声明了三个：

| 子槽位 | 谁在用 |
|---|---|
| `conversation.input.model.label` | provider 插件把徽标挂这里 |
| `conversation.input.model.options` | 官方 / Team 插件的开关行 |
| `conversation.input.model.pane` | 官方 / Team 插件的设置面板 |

所以本插件**只声明自己新造的那一个**：`conversation.input.model.provider-card`（`keyed`，
`scope: 'session'`），供别的插件贡献一张卡片正文。新名字没人占，声明是安全的；上面那三个永远不写。

代价是 provider 徽标在这里不显示、官方/Team 的开关行与设置面板拿不到——能用的选择器，好过带徽标
但不渲染的选择器。

> 单测里有一条断言盯着 `options.children` **恰好**等于 `{ 'conversation.input.model.provider-card':
> { kind: 'keyed', scope: 'session' } }`，另有三条盯着 label/options/pane 仍不声明，别删。

### 2.1 卡片：外壳归本插件，正文归贡献方（v2）

模型卡片的**外壳只有一个实现**：`src/ui/CardShell.js` 的 `renderCardFrame`（卡根、卡头、折叠按钮、
箭头、卡片体容器）。贡献方画**正文**，本插件把 section 和行也按同一套画法递过去；不再支持整卡贡献，
以免 picker 与 provider 同时维护外壳、折叠与无障碍语义。

每张卡按顺序探两次，都走同一个子槽位，entryKey 由贡献方自己起名：

| entryKey | 形式 | 谁画外壳 |
|---|---|---|
| `<cardKey>#body` | v2 正文 | 本插件（贡献方只交 body；可选 `<cardKey>#head` 挂卡头附件） |
| 没有 `#body` | 通用卡 | 本插件（section 标题 + 模型行） |

- `entryKey` 按 provider id 前缀（`cardKeyOf`）：`@huai_xin/dsh-workbuddy` 的 `/cn`、`/intl` 都落到
  同一张卡，所以两个 key 都是 `<包前缀>` 开头；
- **不要在调用 `renderSlot` 后检查 children 判定命中。** 宿主返回的是稍后才由 React 渲染的 outlet，调用当下命中和未命中都没有最终 children；把通用正文作为 `fallback` 传给 Host，由 keyed 派发在渲染阶段选择贡献正文或回退正文。
- v2 的 `ownerProps`：`version: 2` / `cardKey` / `sections` / `activeGroupId` / `searching` /
  `selection` / `onSelectSection` / `onSelectModel` / `renderLabel` /
  `renderSection(section, { label, showEmpty, children })` / `renderItem(group, model)` /
  `renderRow(group, model, decoration)`。
  **行归本插件画**：`renderRow` 给的按钮带 `role="option"`、`aria-selected`、点击提交模型，贡献方只决定
  装饰（圆点、价格、角标）——自己拼一个按钮会丢掉键盘焦点和选中语义；`renderItem` 就是 `renderRow` 不带装饰。
  **没有 `folded`**：折叠时本插件根本不渲染 body，贡献方看不到折叠的卡；
- `#head` 与 `#body` 使用同一 keyed 派发；缺少 `#head` 时 Host 返回空的 display-contents anchor，附件仍位于折叠按钮和箭头之间（箭头永远在行尾）。
- `#body` 把通用正文作为 `fallback` 传给 Host；Host 总会包一层 anchor，但只在最终渲染阶段决定贡献正文或 fallback。
- **ownerProps 覆盖贡献方 `inject` 的同名键**（`{...kit}{...injected}{...slotInjected.props}{...ownerProps}`），
  所以贡献方想注入自己的翻译函数必须换名字（那边叫 `wbT`），否则会被这里的 `t` 顶掉；
- 离线单测没有宿主 kit，`renderSlot` 可能不存在：渲染 helper 用 `typeof` 守住，直接退化成通用卡；
  首帧抛错的表现是插件整个消失（同不变量 12）。
### 3. priority 必须低于官方占用者的 0

`single` 槽位里**最低 priority 渲染**。官方占用者是 `0`，所以要 shadow 必须用负数（本插件
用 `-1`）。用正数会输给官方，插件看起来"没生效"。

### 4. 组件 props 契约来自官方注册的 `inject`

官方的槽位注册交给组件的东西是：

```js
{
  available,                 // 这个会话能不能换模型
  directory,                 // 会话目录的 STORE（不是 controller）
  load: () => {},            // 请求目录加载
  select: (selection) => {}  // 提交选择，返回 { ok, value } / { ok, error }
}
```

`directory` 是 store 本身，有 `getSnapshot` / `subscribe`，**不是**带 `.store` 的对象。
早期版本按 `.store` 读，拿到 `undefined`，组件永远显示"正在读取模型列表"。

`select` 的返回值也**必须原样透传**：官方 `ModelDirectory.select` resolve 出
`{ ok: true, value }` 或 `{ ok: false, error }`，组件靠 `result.ok` 决定关不关面板、报不报错。
早期把它 map 成 boolean，结果是模型切了、面板还开着，档位成功后乐观值也被当成失败清掉。
单测里有一条断言盯着这个。

### 5. locale 快照的字段是 `active`，不是 `locale`

`LocaleRuntime.getLocale()` 返回 `{ active, locales, revision }`。早期读 `snapshot.locale`，
永远是 `undefined`，于是不管宿主切成什么语言，界面都是中文。

注册时把 locale 服务本身（`getSnapshot` / `subscribe`）交给组件，而不是解析成一个字符串：
`inject` 的结果按 session binding 缓存，字符串会一直冻在注册那一刻，切语言不会生效。

**回退链只允许存在一处**：`src/ui/observe.js` 的 `localeIdOf(snapshot, fallback)`（快照 `active`
→ 注册时解析的 `localeId` → `zh-CN`），组件用 `createUseLocale(React)` 一次拿到 `{ localeId, t,
 glyphCaption }`；注册侧用 `localeSourceOf(scope)` + `initialLocaleId(source)`。`ModelPicker` 与
`TeamToggle` 曾经各抄一份 `useSnapshot`、入口里又抄了两遍 locale 解析，改一处漏三处；
`test/unit/observe.mjs` 盯着这条链，别再往组件里写第二份。

### 6. `exports` 必须包含 `"./package.json": "./package.json"`

客户端模块扫描器用 `createRequire(...).resolve('<包名>/package.json')` 定位包，解析失败就
**直接跳过这个 entry**——没有报错、没有日志，插件永远不出现在浏览器里。

### 7. profile 里的本地链接必须是绝对路径

`dsh plugin add <本地目录>` 在 Windows 上会生成**相对路径**的符号链接：

```
node_modules\@huai_xin\dsh-model-picker -> ..\..\..\..\..\..\Projects\dsh-model-picker
```

从 `node_modules\@huai_xin` 往上解析得到 `C:\Users\Projects\dsh-model-picker`——**不存在**。
加载器读不到文件，报：

```
loaded without registering "@huai_xin/dsh-model-picker" via __ModuleLoader__.load
```

这看起来像 bundle 语法错误，实际是路径问题。自查与修复：

```powershell
$link = "$env:USERPROFILE\.dsh\profiles\<profile>\node_modules\@huai_xin\dsh-model-picker"
(Get-Item -LiteralPath $link -Force).Target        # 应当是绝对路径
cmd /c "rmdir `"$link`""
cmd /c "mklink /D `"$link`" `"E:\Projects\dsh-model-picker`""
```

> 排查时先排除这一条：`node --check client.js` 通过、且把产物当 classic script 用 `vm` 跑
> 一遍能正常注册，就说明代码没问题，问题在路径。

### 8. 不要往发布的文件里写 BOM

安装器用 `JSON.parse` 校验 `package.json`，开头的 U+FEFF 会让它抛错，安装被回滚：

```
Cannot validate installed package @huai_xin/dsh-model-picker:
SyntaxError: Unexpected token '\uFEFF'
```

Windows 上最常见的成因是用 PowerShell 的 `Set-Content -Encoding UTF8` 改文件（默认写 BOM）。
改文件请用 .NET 的无 BOM 写入：

```powershell
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($path, $text, $utf8NoBom)
```

`scripts/build.mjs` 和单测各有一道检查盯着这个。

### 9. 样式只用 `--dsw-*` 主题令牌

不用字面色值（图标除外）。令牌改名最多让外观退化，不会让渲染崩掉。尺寸对齐官方菜单：
面板 `max-content` 宽（不是固定值）、条目 `min-height: 34px`、内边距 `5px 7px`。

**悬浮/按下用半透明 interactive 令牌，不要用 `bg-layer-*`。** 这一条踩过：
`.dmp-trigger-effort:hover` 原来用 `--dsw-alias-bg-layer-2`，而它在两套主题里都等于输入框
自己的底色（浅色是 `#fff` 叠在 `#fff` 上，深色是 `#2c2c2e` 叠在 `#2c2c2e` 上），结果悬停
时**什么都没变** —— 整行控件里只有档位按钮没有反馈。`bg-layer-*` 描述的是"表面层级"，
不是交互态。用 `--dsw-alias-interactive-bg-hover`（半透明，叠在任意背景上都可见）。

**已知的例外只有两组，都是"刻意的字面色值"**，别把它们"修"回令牌：

1. 纯白与纯黑（描边、滑块圆环、粒子）。它们要在深浅两套主题下读起来一致，令牌反而更不可控。
2. 两个档位强调色 `#ba82ff` / `#f7c473`，见不变量 13。

卡片自己的身份色**不在本插件的样式表里**了：`provider-card` 贡献方自带样式（比如 workbuddy 的
青绿 `#12bfa0` 写在它自己的 `PICK_CSS` 里，通过 `--dmp-accent` 回灌给本插件的卡片外壳）。
本插件只提供 `--dmp-accent` 这个变量名，不再认识任何具体插件的颜色——所以这张表里也就没有第三项了。

`test/unit/client.mjs` 扫**整张**样式表里的字面色值（不是某一段），白名单就是上面这几项；加新的字面色值
要同时改测试，否则测试会红——这是有意的。扫描范围曾经按 `/* Reasoning effort:` 这条注释切开，只扫滑杆
以下半张：上半张（含 WorkBuddy 的青绿）从来不查，而且那条注释一改名，`split()[1]` 就变成 undefined，
测试从「断言失败」退化成 TypeError。别再用注释当切分点。

### 10. 滑杆的形状用 `clip-path` + SVG 描边，不用 `border-radius`

档位滑杆的胶囊形状**不能**靠 `border-radius`：在宿主里实测过，32px 高、声明 `border-radius: 16px`
的元素画出来圆角只有 ~10px，不管写 `999px`、`calc()` 还是字面量都一样，两端看着就是圆角矩形。

所以形状交给 `clip-path: inset(0 round 15px)`：它同时裁剪元素**和子元素**，轨道、蓝色填充都由它
裁出同一个形状，填充自己不带任何圆角，因此不可能出现"两个圆弧套在一起、角落露底色"。
`border-radius` 留着只是给不支持 `clip-path` 的浏览器兜底。

**描边也必须用 SVG，不能用 `box-shadow`。** `box-shadow` 是栅格边缘：1px 平但发灰，1.5px 落在
像素中间被抗锯齿摊成约 2px 的雾带，看着"脏"。轨道描边是 `<rect>` + `vector-effect:
non-scaling-stroke`，和滑块圆环同一种绘制方式，横向拉伸也不会被压扁。描边宽度 2px、`x/y` 内缩 1px
（SVG 描边骑在路径上，不内缩会被 `clip-path` 裁掉一半）。

配套的数必须自洽：

| 变量 | 值 | 作用 |
|---|---|---|
| `--dmp-rail-height` | 28px | 轨道高度，`clip-path` 的半径按它写（15px = 半高 + 1） |
| `--dmp-thumb-size` | 28px | 滑块直径 |
| `--dmp-stop-left` | 28px | 第一个档位圆心离轨道左端——**故意不等于右端** |
| `--dmp-stop-right` | 16px | 最后一个档位圆心离轨道右端，比半径多半步，留一道细缝 |

整套尺寸是同一比例的（面板 322×177，标题 16px，刻度 11px，提示 11px）。**改大小要成套改**：
只调高度不改半径，端点立刻从半圆退回圆角矩形。

行程是**不对称**的：最左档停在离端头 28px 处（滑块左缘留 14px），最右档留 2px 细缝。这是产品要求，
不是 bug。点数、刻度文字、蓝色填充、原生 range 的指针行程全部由这两个 offset 推导，改一个全都跟着动。

**刻度文字的锚点必须统一为居中。** 早期两端标签用 `transform: none` / `translateX(-100%)` 防止溢出，
结果文字整体偏到档位点左侧，看起来就是"对不齐"。

### 11. 粒子与拖尾

粒子用 `#fff`，**不跟主题令牌**。`--dsw-alias-label-primary` 在浅色主题下是近黑色，会在淡蓝填充
上画出黑点。

- 数量：只渲染 `EMIT` 表的前 N 条，`share` 用二次曲线（低档更稀、高档更密）
- 距离：`--dmp-emit-reach` 直接乘进 `@keyframes` 的位移，最高档到 1.0（约 150px，越过轨道中点）
- 速度 / 频率：`animation-duration` 和 `animation-delay` 同时缩短，两者共同决定"喷得多快多密"

`EMIT` / `TRAIL` 表在 `src/ui/exhaust.js`，**手写**的，不是生成的：`dy0` 上下交替、`dx` 无规律，
是为了让"取前 N 条"也铺满整个截面，同时避免规律感。改这个表要重新检查低档位是否仍覆盖上下边缘
（`test/unit/effort.mjs` 断言了前六条同时有正负 `dy0`、尺寸与旋转的取值域）。

**拖尾只在最高档显示，但节点常驻 DOM**，用 `data-trail` + `opacity` 过渡淡入淡出。条件挂载会让它在
滑块跨过最后一个档位时突然出现/消失。


### 12. `inject` 必须包含**被调用服务自己需要的服务**

这一条踩过，代价是插件在界面上凭空消失了好几次。

`models.directoryFor(sessionId)` 是官方服务的方法，但它跑在**调用方的上下文**里，内部会读
`ctx['remote.session']`。**属性访问**（`ctx.remote`、`ctx['remote.session']`）按 fiber 的 inject
表放行；`ctx.get(name)` 才是那个例外——它明写着 "without the inject requirement"，不受限制。
所以哪怕本仓库一次都没提过 `remote.session`，它也必须出现在依赖表里：

```js
inject: ['locale', 'sessions', 'slots', 'remote', 'remote.session']
ctx.inject(['slots', MODEL_DIRECTORIES, 'remote', 'remote.session'], (scope) => { ... })
```

漏掉的后果不是报错，而是：

```
Error: cannot get property "remote.session" without inject
```

从 `inject` 里抛出 → 渲染层错误边界捕获 → **条目被退役** → 自动改用官方条目。外面只看到"插件
没了"，日志里一条都没有（直到把 `console.error` 转发进宿主日志才现形）。

**这条没法靠单测证伪**：本仓库的单测用的是扁平的假 context，所有服务共用一个隔离域，属性访问
沿父链就能走到，删掉声明照样绿。真实宿主里 composer 是隔离作用域，父链上的 isolate 键对不上就
直接抛。2026-10-24 00:27 的宿主日志里留着一份实证（当时嵌套的 `ctx.inject` 只写了
`['slots', MODEL_DIRECTORIES]`，插件就是这样没的）。别用"单测过了"反推依赖多余。

推论：不能凭"这个标识符没被引用"判断依赖多余。**被调用方需要的能力，就是调用方的依赖。**


### 13. 只有最高两档有专属色，而且颜色是"跟着档位换"的

配色抄自 Codex 的 TUI（它的档位色见 `codex-rs/tui/src/bottom_pane/effort_ignition.rs` 的
`hues()`）：Codex **只给最高的两档上色**，而不是给每一档排一条彩虹。本插件照这个思路：

| 档位 | 颜色 | 来源 |
|---|---|---|
| 最高档 | `#ba82ff` 紫 | Codex Ultra 深色主色 `(186,130,255)` |
| 第二高档 | `#f7c473` 浅琥珀 | Codex Max 深色主色 `(255,178,66)`，按用户要求调淡 |
| 其余档位 | 原来的品牌蓝 `--dsw-static-deepseek-450` | —— |

Codex 每档给三个色相供渐变动画用，这里只用第一个。**别自己排成连续渐变**：正是因为下面几档保持
蓝色，"最高两档不一样"才有信息量。

实现是**一个变量 + 一个属性**：`tierFor(index, count)` 返回 `'top'` / `'high'` / `undefined`，挂到
`data-tier` 上，样式表用属性选择器改写 `--dmp-accent`。滑杆填充、右上角胶囊、刻度高亮、档位按钮
文字全都读这一个变量，所以改一处颜色会自动一致。**粒子不在其中**：它固定白色（见不变量 11），
不跟档位变色。

**`tierFor` 必须导出、并且在两处各算一次。** 档位按钮在输入框那一行，**不在滑杆的 DOM 子树里**，
CSS 选择器够不着；所以 `ModelPicker` 自己算一遍挂到按钮上。它定义在 `src/core/effort.js`
（模块作用域，`ModelPicker` 和滑杆各自 import），就是为了这个。

**颜色的过渡必须写在基础规则上，不能写在 `[data-tier=…]` 那条规则里。** 过渡只有在"结束状态"那条
规则带 `transition` 时才会播放；写在 tier 规则里，进档有渐变、**退档（Max 拖回 High）会硬跳回白**。

**拖拽时不能连颜色一起取消。** 有一条 `.dmp-slider-dragging … { transition: none }` 用来让滑块跟手，
但用户恰恰是在拖动时跨越档位边界——那里必须保留 `background-color .34s`，只让几何属性（`width` /
`left`）归零。这条是踩过的：整组 `transition: none` 会让颜色最该平滑的时刻硬跳。

### 14. 智能体团队开关必须自绘，走工具栏图标按钮（`conversation.input.left`）

官方模型菜单底部有一行「智能体团队协作」开关（模型 / 推理等级 / 智能体团队协作，三项）。本插件
把整个 `conversation.input.model` 覆盖掉了，那一行也跟着没了。它**不能靠注册槽位要回来**，只能自绘。

**为什么拿不到官方的贡献项：** 那一行是官方 Team 插件注册在
`conversation.input.model.options`（开关行）和 `conversation.input.model.pane`（设置面板）上的。而
**子槽位声明是按 key 独占的**（同不变量 2），官方 `ui-model-selection` 已经声明了 `options` / `pane` /
`label`，本插件连 `children` 都不能写 —— 拿不到 `renderSlot`，官方的贡献项就永远画不出来。所以这个开关
由本插件自己画，注册在输入框工具行左侧的 list 槽位 `conversation.input.left`（权限/Plan 按钮之后），
数据与写入仍走官方同一条通路：

| 用途 | 通路 |
|---|---|
| 读状态 | `props.useProjection('agentTeam')` → `TeamProjection` 或 `undefined` |
| 写状态 | `scope.get('remote.agentTeams').setEnabled(sessionId, enabled)` |
| 隐藏行（子会话） | `props.useSession(s => s.subagent !== null)` / `props.useSessions(s => s.byId[id].origin === 'subagent')` |

**组件在 `src/ui/TeamToggle.js`（`createTeamToggle(React)`）。** 只注册一个 32×32 的图标按钮（自绘 SVG，
`currentColor`），开启态用主题强调色 + 淡色圆形底，关闭态用弱化的 label 色；点击在开/关之间直接切换，
**不再弹出关闭确认**（用户明确要求关的时候直接关）。失败通过按钮下方的 `dmp-team-fail` 提示。

**`conversation.input.left` 是 list 槽位：注册时必须带 `options.id`。** 漏了会让 `SlotCore.register` 抛
`list slot "conversation.input.left" requires options.id`，异常从 `slots.inject` 回调逃出后整个注册丢失、
界面无提示。离线单测的 mock 不校验这条，改动后要在真实宿主日志里核实。

**`useProjection` / `useSession` / `useSessions` 是 session scope 槽位的标准 props**，但没装宿主 kit 的
环境（离线单测）没有它们，仍要用 `typeof … === 'function'` 探一下；首帧抛错的表现是**插件整个消失**
（同不变量 12）。

**`undefined` 是「能力不存在」，不是「关闭」。** `useProjection('agentTeam')` 返回 `undefined` 时（Team
插件没装 / 没启用 / 还没推帧），整个按钮不渲染，也不退化成一个关着的开关。

**`remote.agentTeams` 必须进 `inject` 数组，但绝不能进 `ctx.inject` 的等待列表。** 两条方向相反：

- 进 `inject` 数组（`plugin.inject`）：通过 `scope.remote.agentTeams` 属性访问服务时，Cordis 按 fiber 的
  inject 表放行，漏了就是 `cannot get property … without inject`（同不变量 12）；
- 不进 `ctx.inject([...])` 的等待列表：那个列表是「等到这些服务都在才注册槽位」，Team 插件没启用时
  这里会永远等下去，本插件的槽位就永远不注册 —— 插件又消失了。团队开关的注册只等 `slots` 和 `locale`，
  不依赖 `modelDirectories`。

服务键的格式是 `function remoteServiceKey(namespace) { return 'remote.' + namespace }`，由官方
`RemoteNamespaceService` 构造时套上。所以 `scope.get('remote.agentTeams')` 和
`scope.remote.agentTeams` 都指同一个实例；本仓库用前者，因为它**不受 inject 表限制**，一个没装 Team
的安装能优雅地退化成「不画这个按钮」而不是抛错。

**这个开关不能长得像菜单触发器。** 单测断言输入框里恰好有 2 个带 `aria-haspopup` 的按钮、面板里恰好 3
个 `role` 为 `option` 的按钮；团队按钮用 `aria-pressed` 表达状态，两样都不沾。

## 数据层契约（官方提供，本插件只消费）

组件从 `directory` store 读这些字段：

| 字段 | 含义 |
|---|---|
| `current` | 当前选择（`{ provider, model, reasoningEffort }`） |
| `routable` | Host 是否还接受这个选择 |
| `groups` | 按 provider 分组的模型列表 |
| `failures` | 加载失败的 provider 组 |
| `status` | `idle` / `loading` / `ready` / `selecting` / `error` |
| `pending` | 正在结算的选择 |
| `error` | 失败信息（加载失败和选择失败共用这个字段） |
| `retainedEffort` | 模型没有 `reasoning` 时沿用的档位名。本插件**不读**它：没有声明档位的模型直接不显示档位控件 |

触发器的文案优先级：`status === 'loading' && current === null` 时显示"正在读取模型列表"，
否则显示模型名，再否则显示"没有可用模型"。

`error` 分两种来源，用 `lastActionRef` 区分：只有**加载**失败才进模型面板里的 note；
**选择**失败走面板上方的提示框（文案归 `src/core/selection.js` 的 `failureOf`）。

「哪个档位算当前」「pending 是不是在换模型」也都在 `src/core/selection.js`：`resolveEffort` 负责三段
回退 + 换模型不继承旧档位，`isSwappingModel` 负责把换档位从换模型里摘出去。组件只拿结果渲染，
别再在 `useMemo`/`useRef` 里把规则写第二遍。

### 卡片正文由贡献方决定（本插件只画外壳）

本插件**不认识**任何一个 provider 的专属数据：没有状态服务、没有轮询、没有账户行、没有倍率/负载
圆点、没有强调色表。这些都属于"那个插件自己的事"，由它通过 `provider-card` 槽位（不变量 2.1）
贡献进来。

- 外壳（`dmp-card` / 卡头 / 折叠按钮 / 箭头 / 卡片体容器 / `role="group"` / `aria-label`，以及卡片底色
  `--dsw-alias-bg-layer-1`）**只有一个实现**，在 `src/ui/CardShell.js`：v2 贡献方拿到的是 body 的
  位置，不需要也不应该重画卡头——它画的卡头和本插件的差一个像素、差一个箭头，用户立刻看得出来。
- **主题色归贡献方**：卡片根上声明 `--dmp-accent`（workbuddy 是青绿 `#12bfa0`），选中行、标签
  下划线和淡色细节都跟着变。本插件只定义变量名与默认值（品牌蓝），不装任何具体插件的颜色。
- 正文归贡献方：它拿到 `sections` / `activeGroupId` / `searching` 和 `renderSection` /
  `renderItem`，爱画什么画什么（标签页、账户行、圆点、续期按钮都行）。本插件不替它兜数据，
  也不替它翻译；行和 section 的画法由本插件提供，是为了让两张卡的行高、角标、空态一致。
- 贡献方**没装 / 没注册 / 返回空**时，本插件渲染自己的通用卡（section 标题 + 模型行），
  列表照常可用。所以"迁走一张卡"不会让列表在某些安装上塌掉。
- 贡献方抛错是它自己的问题，但**会连带把这张卡片炸掉**——两边都别在渲染期做会抛的事
  （首帧抛错的表现见不变量 12：整条注册退役）。

### 合并卡：同一插件的多个部署合成一张卡

**全部规则集中在 `src/core/cards.js`**：`cardsFor(groups, query)` 是纯函数，返回
`[{ key, title, sections: [{ group, label, models }] }]`——分组、标题、小节名、卡片顺序、行排序、
搜索都在里面，组件只负责把结果画出来。它不碰 React / DOM，所以 `test/unit/cards.mjs` 可以直接
断言每条规则；改卡片行为先改这个文件，别把规则又写回 `ModelPicker.js` 的 `useMemo` 里。

`cardKeyOf` 把 provider id 的最后一段去掉当作卡片 key（`@huai_xin/dsh-workbuddy/cn` 与 `/intl`
→ 同一张卡）；没有 `/` 的 id 自成一张卡，这是常态。**合并是按 id 前缀算的，没有 provider
白名单**，别为了某个插件写死名字。

- 卡片头写两边显示名的**公共前缀**（去掉前缀后什么都没剩时保留原名）；
- 卡内每个部署是一个 section；通用卡在模型行上方补一条 `dmp-card-section-label` 说明归属，
  多个 section 才有这一行，只有一个时不画（自己跟自己分组没有意义）；
- section 标题取"显示名去掉公共前缀"的碎片（`labelOf`）；
- **section 的顺序就是目录顺序，没有额外排序**：原来的 `cn`/`intl` 优先级跟着状态服务一起迁走了，
  所以 `sections` 原样保留目录注册的顺序，贡献方的 `activeGroupId` 默认落在 `sections[0]`。
  合并卡若要「先大陆后境外」，由目录注册顺序或贡献方自己决定——别在这里加回 `REGION_ORDER`；
- 贡献方拿到的是**完整的 sections 数组**（`{ group, label, models }`），一次只看一个部署还是全列出来，由它决定；
- **通用卡不会有空 section**：`cardsFor` 直接略掉那一刻零模型的分组（标题盖在空处是噪音）。
  空小节只可能出现在贡献方自己的卡里——它在快照里看见一个有凭据、但模型还没注册的部署，
  会补一个「暂无可用模型」的小节（`t.noModels` 的用法见那边）。

### 卡片的顺序不是目录顺序，是官方选择器的顺序

`orderByProvider`（`src/core/order.js`）：`deepseek-account` → `deepseek-official` →
其余保持注册顺序，和官方 `ui-model-selection` 的 `orderModelProviders` 一致（那份源码在
`@deepseek-ai/dsh-client-ui-model-selection/lib/client.js`，注意它用的是 `toSorted`）。

排序作用在**卡片层**（`cards` 的 key，即 `cardKeyOf` 的结果），所以合并卡只占一个位置；平局用
数组下标显式打破，**不依赖引擎的排序稳定性**——"其余保持原序"是复刻契约的一部分。
**在官方规则之上钉一条本仓库自己的例外：`@huai_xin/dsh-workbuddy` 的卡片固定置顶，排在官方两者
之前**（`PINNED_PROVIDER` → rank -1，判定走 id 前缀，所以 `/cn`、`/intl` 和将来的部署都归同一张
置顶卡）。那张卡带着实时余额、负载和登录入口，是用户打开列表首先看的东西；这是关于**这张卡**的
产品判断，不是"provider 可以自己排序"的通用钩子。要改就改 `order.js` 并同步测试里的卡片顺序断言
（`test/unit/client.mjs` 期望 `WorkBuddy` 在最前）。

**搜索时也按这个顺序**，不要改成"命中的排前面"：卡片在查询变化时跳位置比顺序不完美更糟。

### 其它卡片 / 搜索约定

- **没有搜索词时，模型行按名字排序**（`cards.js` 的 `sortByModelName`）：`localeCompare` + `numeric: true`
  （V3.9 在 V3.10 前）+ `sensitivity: 'base'`（大小写不影响顺序），**按 section 各排一次**，
  多个部署的行逐行对齐。有搜索词时保留 `rankByName` 的相关性顺序，不重排。
- **卡片头里就是折叠开关，折叠状态跨会话记忆。** 卡片头那一行永远是 `div.dmp-card-head`，里面的
  折叠控件在无搜索时渲染成 `button.dmp-card-head-toggle`（`aria-expanded` 挂它），点击切换；
  折叠的卡片不渲染卡片体。
  读写规则在 `src/ui/fold.js`（`createFoldStore` / `isFolded`），**组件不直接碰 localStorage**；
  「搜索时强制展开」就是 `isFolded(ids, key, searching)` 的第二条分支，别再在渲染里写第二遍。
  状态存在 localStorage 的 `dsh-model-picker.collapsed-cards`，**只存折叠的卡片 key**（合并卡存
  包前缀，单 provider 存 provider id；不在表里 = 展开），provider 消失再回来时自然自洽。选这个
  通道是因为客户端的 Cordis 配置运行期只读、没有写回路径——官方客户端插件（侧栏宽度、会话草稿、
  快捷键）也都是存 localStorage。GUI 一直从 `127.0.0.1:43120` 提供，origin 稳定，所以重启不丢。
- **搜索时所有卡片强制展开。** 折叠的卡片不能把命中项藏起来；此时卡片头渲染成 `div`（不是
  button），避免出现"看起来能点、点了没反应"的控件。保存的折叠状态不动，清空搜索就恢复。
- **折叠状态由外壳掌握，v2 贡献方根本看不到 `folded`。** 折叠时外壳不渲染 body，所以正文组件
  不会被挂载。
- **给 provider 插件作者的提醒（数据层，不在本仓库代码里）**：登录 / 登出、开关模型之后要发
  `notifyModelTopology(ctx)`，否则官方目录缓存不失效，新模型要等很久才出现（workbuddy 0.8.0 的
  `login` 就漏过这条）。客户端侧没有公开的 `refresh()`，唯一能触发重读的是宿主的
  `llm/adapters-updated` 转发事件。
- **选中行用 `--dmp-accent`（`--dsw-static-deepseek-450`），深浅主题同一个蓝。** 原来用
  `--dsw-alias-brand-primary`，而它在深色主题下解析成 neutral-bluish-1000（近白）、浅色下近黑——
  选中态看起来"只是加粗"，没有颜色。选中行和滑杆的填充、档位标签共用这个变量，别换回别名。
  注意这个变量的**默认值**是品牌蓝，只有滑杆和档位按钮各自的子树里会被 `data-tier` 改写成
  紫 / 琥珀（不变量 13），所以模型列表的选中行永远是蓝的。
- **拖档位成功 → 面板不关。** 档位是转盘不是提交；拖动期间滑块必须一直跟手（`onInput` 只更新本地
  `dragging`，不发给 Host），松手才 `onChange` 提交一次。提交期间**不能** disable 输入框，否则
  第一个刻度就把手势打断了。
- **档位失败 → 提示框，不出现在面板里。** 提示框默认收起，点开才显示 `code: message`。
- **切档位时模型按钮必须保持原样。** 目录对"换模型"和"换档位"报的是同一个 `selecting` 状态，
  但 `pending` 里的三元组能区分：`provider/model` 与当前选择相同 = 只换了档位。早期直接用
  `pending !== null` 判断忙碌，于是每拖一格，模型按钮就变成"切换中…"并变灰一次 —— 看起来像
  模型按钮自己在闪。现在只有 `pending` 指向**另一个模型**时才算忙碌。
- **忙碌不改变外观，只挂 `aria-busy`。** 真换模型时也**不再**把按钮文字换成"切换中…"、也不再
  disable：文字一换，按钮宽度就变，而面板的包含块就是这一行——面板会跟着横移，用户看到的是"每选
  一次闪一下"。
- **模型按钮里的文字靠右**（`.dmp-trigger` 的 `justify-content: flex-end` + `.dmp-trigger-text` 的
  `text-align: right`）。按钮是定宽的，名字短的时候左侧自然留白，名字和箭头因此贴在一起、贴近右边缘；
  别把整组控件推到行尾去——那会让模型按钮跑到别处，和输入框里其他控件脱节。
- **两个触发按钮都是定宽**（模型 `min(160px, 34cqw)`、档位 `80px`，都 `flex: none`），名字长了
  就截断。它们以前是内容宽度，模型名一变长/变短，整行的宽度和位置就变；面板锚在这一行里，于是
  跟着漂。定宽之后行宽恒定，面板才可能真正定住。
- **响应式由宿主整行判定统一控制。** 模型/档位文字和箭头读取
  --dsh-composer-model-text-display，图标读取 --dsh-composer-model-icon-display；
  [data-model-compact] 下两按钮宽度变为 34px。宿主 observeControlRow 会先清除这个属性，
  同步恢复完整按钮尺寸，再测量整行是否放得下；不能用 React 的异步 compact 状态覆盖它，
  也不要重新引入根节点、祖先宽度或隐藏文字探针。当前实现是纯 CSS + 宿主属性，没有活跃的宽度
  计算或局部测量。工具栏换行后 picker 单独能放下，
  不代表所有控件能放同一行。两个模式统一用 data-tooltip 自绘提示，避免双提示。

- **面板定位用像素**（`offsetParent` 的 `getBoundingClientRect().left`），不是 `left: 50%`：
  百分比跟着按钮宽度走，模型名一变就漂。宿主对重复的三元组本来就会去重，不需要靠 disable 挡双击。
  算式在 `anchor.js` 的纯函数 `anchorLeft` / `panelWidthFor` 里：居中、视口左右夹取、滚动容器夹取、
  未测量时按 `fallbackWidth` 起草并封顶，全是数字游戏，`test/unit/anchor.mjs` 直接断言；hook 只负责
  量 DOM 再把结果塞进 `left`。打开时观察面板、触发器与滚动容器尺寸，关闭时断开观察器；
  不再根据分组/行数猜面板是否变宽。改定位规则改那两个函数，别把算式再写回 `measure` 里。
- **面板在测量完成前停在屏幕外左侧（`left: -9999px`），并且用 `useLayoutEffect` 测量。**
  这一条是"打开档位面板时整个聊天区弹一下"的根因修复：面板挂在会话的纵向滚动容器里，用
  `useEffect` 时它会先以初始位置画一帧——那一帧一旦伸出容器的右边缘，浏览器就补一条**横向滚动条**，
  容器可用高度随之减少，底部粘着的输入框和聊天区被顶上去；下一帧挪回正确位置，滚动条消失，于是
  "弹出来又马上消失"。负数溢出会被裁掉、不会产生滚动条，所以停在左侧既能量到宽度又不会撑出滚动条；
  `useLayoutEffect` 保证这一停不会真的画出来。**别把初始位置改回 0**，也别换成 `useEffect`。
- **关闭任何面板 → 清空搜索词和提示框。** 否则下次打开还带着上次的过滤条件，看着像"模型变少了"。
- **搜索用 `rankByName`**（`src/core/rank.js`），和官方 `/` 菜单同一套算法：有序子序列匹配，
  前缀优先。模型 id 作为第二个搜索键。
- **档位标题**：中文用矢量字（CJK 轮廓），其他语言直接印 `t.effortHeading` 文本。
- **无键盘导航**：模型列表没做 ↑/↓，是有意的取舍，不是遗漏。
- **面板只做水平 clamp**，固定向上开。垂直翻转不做。


## 排查

宿主日志（`%APPDATA%/DSH Desktop/logs/host/dsh-*.log`）：

| 日志 | 含义 |
|---|---|
| `host 半边已 apply` | 宿主侧加载了 |
| `client.js 已执行，开始注册 factory` | 模块被下发了 |
| `factory 已运行，正在装配插件对象` | `require('react')` 拿到了 |
| `apply 已调用（slots=就绪）` | apply 跑了，槽位服务可见 |
| `modelDirectories 缺失，暂不注册` | 官方服务还没注册，等它出现 |
| `槽位未注册：slots 缺失` | 槽位注册表没拿到 |
| `槽位回调已运行，准备注册 occupant` | 槽位回调触发，正在注册 |

判断顺序（先开启下文的加载诊断；默认静默时没有客户端阶段日志是正常的）：

- 已开启诊断，宿主那行有、客户端一行都没有 ⇒ 查模块下发、`exports` 自引用及链接
- `页面 error：SyntaxError: Identifier '…' has already been declared` ⇒ 同一个 entry 在页面里
  被执行了第二遍（见"构建"一节）。先确认磁盘上的产物带不带 IIFE 外壳（`node --check` 之后看第
  一行是不是 `(() => {`）；带外壳还报，说明页面跑的是没有外壳的旧产物
- 有 `apply 已调用` 但槽位不显示 ⇒ 组件首帧抛错
- 一直停在 `modelDirectories 缺失` ⇒ 官方 `ui-model-selection` 没启用（不变量 1）
- 显示"正在读取模型列表"不动 ⇒ `directory` 契约不对（不变量 4）

**改完 `client.js` 要重启宿主**，只刷新页面通常还是旧代码。

## 宿主半边

`index.js` 注册 `/model-picker/client-log` 路由，浏览器与宿主统一使用 `shared/diagnostics.js`
脱敏；`package.json` 的 files 必须包含 shared/*.js，避免发布后宿主入口导入失败。
客户端加载阶段诊断默认关闭，不监听整个页面的 error / unhandledrejection。排障时设置：

```js
localStorage.setItem('dsh-model-picker.debug', '1')
```

重载后各加载阶段以 info 级别输出，并发到宿主日志。结束排障后移除该键即可恢复静默：

```js
localStorage.removeItem('dsh-model-picker.debug')
```
