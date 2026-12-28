# GM 调度引擎 · 共梦（GongMeng）

面向 **SillyTavern（酒馆）+ 酒馆助手（Tavern Helper / JS-Slash-Runner）** 的叙事事件调度、持续事件与余韵追踪、在册暗线、剧情日历播报及可视化工作台插件。

本仓库同时承载两项用途：
1. **线上热更新分发源**（`manifest.json`、`dist/gm.js`、`content/`）：供玩家端「GM 调度引擎加载器」在线检查并拉取版本更新。
2. **多模块工程源码**（[`src/`](./src)）：完整的模块化开发源码与零依赖构建脚本，支持一行命令**逐字节可复现构建**出与线上 `dist/gm.js` 完全一致的产物。

---

## 目录结构

```text
gm-engine/
├── manifest.json          # 线上引擎版本清单（stable / beta 双通道与 SHA-256 校验值）
├── dist/
│   └── gm.js              # 单文件构建产物（由 src/build.mjs 拼装生成，未压缩混淆）
├── content/               # 独立热更新内容包（官方事件包与提示词包增量数据）
├── LICENSE                # 开源与非商用二改授权条款
└── src/                   # 模块化工程源码目录（零第三方 npm 依赖，Node.js 18+ 直接构建）
    ├── build.mjs          # 主构建脚本：拼装各子模块、主题 CSS、r17 面板与出厂种子 → built-content.js
    ├── build-r17.mjs      # 共梦 r17 面板子组装器
    ├── pack.mjs           # 打包脚本：将 built-content.js 封装为酒馆助手可导入的脚本 JSON
    ├── loader-src.js      # 自动更新加载器源码（多镜像竞速、SHA-256 校验、版本固定与回滚接力）
    ├── gm-engine-script.js# 引擎顶层入口、生命周期挂载、GENERATION_STARTED 调度与 <GM变量> 记账分诊
    ├── gm-pick.js         # 概率/权重抽签内核、均权/避重/自然降权、落地轮数映射
    ├── gm-dynpool.js      # 动态虚拟事件池（超随机 / 自定义）
    ├── gm-replay.js       # 楼层历史快照重放、占用锁与余韵重算、Swipe 分页归属核验
    ├── gm-render.js       # <gm_dispatch> 调度台指令渲染拼装
    ├── gm-proto.js        # 引擎执行协议层模板
    ├── gm-tpl.js          # 调度台逐句可编辑文案模板
    ├── gm-prompts.js      # 《GM引擎·自动》世界书自动维护与分口味提示词挂载
    ├── gm-prompt-editor.js# 提示词模块可视化编辑与差异比对
    ├── gm-ai.js           # AI 写事件（导演骨架稿、种子抽牌、子风味与硬禁词拦截）
    ├── gm-eventedit.js    # 事件库增删改查、多文件/文件夹预检导入与分池 ZIP 导出
    ├── gm-calendar.js     # 剧情日历推进、公历/农历换算与角色生日计算内核
    ├── gm-calpage.js      # 节日模板管理与日历包导入导出
    ├── gm-darkpage.js     # 在册暗线追踪与快照同步
    ├── gm-regex.js        # 消息美化配套正则（StateLink 骰台 / 变量隐藏 / 旧笔记清理）托管同步
    ├── gm-regex-signature.mjs # 配套正则签名散列计算
    ├── gm-content-*.js    # 远端事件包/提示词包版本校验、拉取与逐条审阅合并（4 个模块）
    ├── gm-npclife-bridge.js # 外部插件「活世界（NPC Life）」单向只读联动桥接层
    ├── gm-turn-diag.js    # 骰台状态读取多源回退与本机脱敏诊断
    ├── gm-loader-upgrade.js # 旧版加载器检测与看门狗安全升级
    ├── gm-history.js      # 内置版本更新日志模块
    ├── gm-dialog.js       # 统一主题弹窗组件
    ├── gm-page1.js / gm-ui.js / gm-panel.css # 经典面板与 D20 悬浮球样式与交互
    ├── gm-r17.js          # 共梦 r17 iframe 工作台宿主桥接层
    ├── panel-r17/         # 共梦 r17 工作台前端子模块（app / studio / library / prompts / calendar / live / settings / help）
    ├── EVENT_DB.js / prompts-factory.json / calendar-packs.json / tag-seed.json / seed-packs.json # 内置出厂种子
    ├── release-notes/     # 历次版本更新说明文本
    └── assets/            # 自包含构建依赖资源（出厂事件包元数据、配套正则 JSON、加载器基线）
```

---

## 本地构建与打包指南

本工程**零外部 npm 依赖**，只需安装 **Node.js 18 或更高版本** 即可直接构建。

### 1. 构建单文件引擎代码

```bash
cd src
node build.mjs
```

构建完成后会在 `src/` 下生成 `built-content.js`（并自动通过 `new Function` 语法检查）。
> **可复现构建校验**：在未修改源码的情况下，`src/built-content.js` 与仓库根目录的 `dist/gm.js` 逐字节完全一致（SHA-256 相同）。

### 2. 打包为酒馆助手可导入的 `.json` 脚本

```bash
# 推荐：指定你的二改名称打包（默认自动生成全新脚本 UUID，不会覆盖玩家原有的官方加载器）
node pack.mjs --name "共梦·我的二改测试版"
```

打包完成后会在 `src/` 下生成 `GM调度引擎-脚本.json`，到 SillyTavern 的 **酒馆助手（Tavern Helper）→ 脚本库 → 导入** 并手动点亮开关即可运行。

常用可选参数：
- `--name "<脚本名称>"`：自定义导入酒馆助手后显示的脚本名（默认 `GM 调度引擎（本地）`）。
- `--out "<文件路径>"`：指定输出的 JSON 文件路径。
- `--new-id`：强制重新生成一个新的随机 UUID（默认首次打包自动生成新 UUID，后续重打包自动沿用同路径 JSON 里的 UUID 以便同脚本覆盖调试）。

---

## 开源、二传与二改授权说明

作者欢迎社区开发者与创作者学习、研究本工程源码，并**允许二传与二改分享**，请遵守以下约定（详见 [`LICENSE`](./LICENSE)）：

1. **保留原作者署名与来源**
   - 二传原版或发布二改/衍生版本时，请在发布帖、说明文档或面板关于信息中**保留原作者（泠泠 / `kkaggome`）与原项目「GM 调度引擎（共梦）」署名及本仓库链接**。
   - 二改版本请明确标注为「二改 / 衍生版」，请勿冒充官方原版发布。
2. **二改防冲突约定（保护玩家存档与加载器）**
   - **必须使用独立脚本名称与脚本 `id`**：使用 `node pack.mjs --name "..."` 默认即会生成全新的随机 UUID；**请勿**将二改脚本的 `id` 硬编码回官方加载器 ID（`899691ea-bc21-4bd8-bc53-90a637975158`），否则玩家导入你的二改版时会直接覆盖掉官方自动更新加载器，或同时点亮两份脚本导致每轮重复抽签。
   - 若你的二改大幅变更了内置提示词结构或全局变量账本格式，建议同步修改 `gm-prompts.js` 中的自动世界书名称（原版为 `GM引擎·自动`）及全局变量键名前缀，以免与原版脚本互相覆盖配置。
3. **严禁任何形式的商业用途（Non-Commercial）**
   - 本项目源码、构建产物及任何二改衍生版本**仅供免费学习与非商业分享**。
   - 严禁用于直接售卖、付费群/赞助解锁、捆绑角色卡/预设收费贩卖、有偿代装或任何其他商业牟利行为。
