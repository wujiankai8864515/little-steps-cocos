# 协作与 Mod 入门

## 先运行默认游戏

用 Cocos Creator 3.8.8 打开工程，等待资源导入；打开 `assets/mods/base-shell/scene.scene` 并预览。初始只启用 base-card 和 base-avg，三个扩展示例默认关闭。

预览运行的不是 TypeScript 源码，而是 `temp/programming/packer-driver/targets/preview/` 里上次打包的 JS。用外部编辑器改脚本后，若 Cocos 窗口未刷新，预览会继续跑旧 bundle。无需删 `library/`：先停止预览，在 Cocos 菜单 **开发者 → 重新编译脚本**（或 **资源管理器 → 刷新** 后重开预览）；也可在项目根执行 `sh tools/refresh-preview-scripts.sh` 仅清预览脚本缓存，再点一次预览。控制台出现 `[avg_plus] 预览/运行音频播放入口已断开` 且 `globalThis.__avgPlusAudioSilencerDone === true` 表示静音补丁已执行。

当前 default profile 已为调试付费备用牌入口开启 `base-card.config.singleBackupCardTest`：开局只有 1 张可操作备用牌，开场当前牌不计入其中；开场当前牌和第一次翻出的备用牌都不与开局可点牌相邻，抽完即可看到加 5 张入口。重开仍回到单张模式。恢复正常模式时将此开关设为 `false` 并重新进入会话，开局即有 10 张备用牌。此测试约束参与快照与回撤，正常模式不限制或偏向任何点数。

牌型区最多 51 张，正面牌与尚未翻开的背面牌的实际牌面均唯一，当前牌也不得与它们重复。重复固定牌（含固定当前牌冲突）或超过 51 张的配置直接拒绝，不会随机替换设计牌或少发备用牌。

备用牌只记录数量，翻出前没有固定牌面，因此牌型区、当前牌和备用牌数量之和可以超过 52。每次翻备用牌时，同步规则事务从 52 种牌面中排除所有仍在牌型区的牌，再等概率抽取新当前牌、消耗 1 张备用牌并保存随机状态；表现随后读取已提交的牌面播放动画。旧当前牌本次即释放，允许再次抽到同一牌面；命中牌从牌型区移动到当前位，其被替换前仍只占一个位置。历史牌不占用候选，免费抽牌计数仍最多累计 10 次；备用耗尽后付费加 5 张只增加数量，不预抽牌面或消耗随机数。

回撤恢复牌面、备用数量、免费抽牌计数及随机状态；回撤后重做同一翻牌动作会得到相同牌面，回撤费用仍按原规则递增。重开恢复该会话的初始牌局、金币与随机状态并清空回撤历史。`base-card` 自 2.0.0 起使用 `SolitaireCoreSnapshot.schemaVersion=2`，以 `stockRemainingCount` 代替旧 `stockPile/deck`；旧版本快照明确拒绝恢复，不自动迁移预定牌面。

组合配置：`assets/art/resources/mods/profiles/default.json`。
- reward-variant：enabled=true 后，multiplier 控制四连击奖励倍率，1–100 整数。
- story-branch：routes 的键为 `章节ID/页面ID/选项下标`，下标从 0 开始，值为 `目标章节ID/页面ID`。仅支持同一次加载的章节内页面。
- cinematic-style：启用后读取 `assets/art/resources/effects/card.json` 和 `avg.json`。

配置改变后停止并重新运行预览；当前会话的规则组合不会中途变化。剧情章节目录由 `assets/art/resources/config/avg-chapters.json` 维护；AVG open 回调的第二参数可选择章节 ID。当前首页仍保留默认剧情入口，增加入口在 base-shell 内完成。页面 page 使用数字字符串并按数值顺序加载，chapter/page 组合不可重复；新增页后无需修改代码里的页数。

## 美术日常工作

1. 在 art 内添加图片、动画、prefab，保留原有 `.meta`。
2. 调整已有 prefab 外观，但保留接口要求的节点名称。
3. 在效果配置中添加一条效果，指定事件、挂点、参数，按顺序排列。
4. 本地预览，确认退出、重开、回撤后没有残留节点。
5. 提交资产、配置与 meta；不需要修改 foundation。

可配置类型：pulse、shake、fadeIn、moveIn、sprite、prefab。常用字段：id、kind、target、enabled、duration、delay、x、y、scale；shake 使用 amount。when 可限制为精确关卡 ID，或 AVG 的 `章节ID/页面ID`。

卡牌事件：card.open/play/draw/reward/wild.prepare/wild.cancel/addBackup/rollback/complete。玩家在仍有可消除牌时点击备用牌，会保留牌局状态、摇摆提示所有可消除牌，并触发 card.invalid；其他非法动作仍由框架拒绝，不触发成功表现。
卡牌挂点：root、content、current、backup、progress、coin、wild、addBackup、rollback。source 是适配器提供的可选挂点，默认示例不提供它。
AVG 事件：avg.page.enter/page.turn/choice/chapter.end；挂点：root、background、roleLeft、roleRight、dialoguePanel、choices、endOverlay。

例如 card.reward 中加入：
```json
{"id":"coinPulse","kind":"pulse","target":"coin","duration":0.3,"scale":1.15}
```

新 prefab 放到 `assets/art/resources/effects/...`，配置 asset 使用相对于 resources 的路径、不带扩展名。sprite 使用 `effects/.../spriteFrame`。也可指定已有 Bundle 名及其内部资源路径。prefab 默认播放根节点 Animation 的指定 clip/defaultClip；粒子可使用 playOnLoad。duration 为实例保留时长，到期或取消会销毁。持续背景效果应写成有明确清理的 Mod 脚本，不要用无限 duration。

## 新增脚本 Mod

1. 复制 templates 下的示例说明，创建 `assets/mods/packages/<id>`。
2. 编写 manifest.json 和工厂 index.ts；manifest 包含 id/version/apiVersion/order/requires/conflicts。
3. 运行 `node tools/generate-manifests.cjs` 生成 ModManifest.ts，确保引擎无需直接导入 JSON 脚本模块。
4. 在 `assets/mods/Registry.ts` 的已知模块名单和工厂装配中注册。这个文件是应用装配点，不是 foundation。
5. 在 Profile 添加开关和配置，添加状态校验与行为测试。
6. 新能力需要的图片/prefab 放到 art/mod-assets 或对应可加载 Bundle 中。

只改倍率、速度、位置时改配置，不要创建新的补丁 Mod。配置跟随能力；通用资产独立管理。玩法模块有持久计数时须明确重开与回撤行为。

## 验证与故障定位

执行 `sh tools/check.sh`：严格 TypeScript 检查、运行时/玩法测试、资产与清单检查。无系统 Node 时使用本机 Cocos 自带 Node。需要先用 Cocos 打开工程生成 temp/declarations。

控制台 [Mods] 包含 mod、stage、action、message；状态快照不能包含资源对象。遇到加载错误先查 Bundle 和 config 路径；同一动作处理器重复会在装配时报错；版本或组合不同的快照不会恢复。

## 两人如何分工

以能力包分工，而不是把“含数值”一律归程序。卡牌飞行速度、轨迹、时长属于表现参数；扣费、命中判定、奖励和回撤属于玩法状态。二者都可以由 Mod 实现，但结算写在同步事务钩子，动画只读取提交结果。

| 工作 | 常用目录 | 合作方式 |
|---|---|---|
| 框架、接口、资源生命周期 | foundation | 由框架维护者统一维护；修改协议时双方同步版本 |
| 基础玩法和新玩法包 | mods/base-*、mods/packages | 每个能力包有负责人；逻辑与表现可以在同一个包内合作 |
| 图片、prefab、动画和布局 | art | 内容负责人维护，节点合约由双方约定 |
| 组合开关、倍率、效果参数 | art/resources/mods、art/resources/effects | 内容负责人可调；规则参数变化需共同验收 |

双方各自一个本地 Git 工作目录是正常协作方式，GitHub 是共同的正式版本；不要让两台 Codex 同时改同一个服务器工作目录。使用功能分支与小提交，开始工作先拉取，避免同时修改同一个 prefab/配置。目录约定能减少冲突，但不是访问权限隔离；需要硬性审核时，在 GitHub 配置实际账号的 CODEOWNERS/分支保护。仓库没有写入虚构账号。

伙伴最少学习：打开工程和预览、找到指定配置、保存并检查、查看 Git 差异和提交；脚本改动可以交给 Codex。无需学习整个内核再开始制作效果。Figma 继续做设计，运行资产与已接入的布局以项目内对应资源为准。
