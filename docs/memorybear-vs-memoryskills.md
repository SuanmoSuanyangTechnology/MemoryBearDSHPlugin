# dsh-memorybear 与 dsh-memoryskills 功能差异分析

> 结论先行：两个包共享同一套骨架（`@redbearai/dsh-memory-core` 的宿主适配、表单框架、凭证、消息工具、`defineTool`），
> 更新检查、配置页热刷新、凭证存储等能力**不构成差异**。真正的差距集中在 MemoryBear V1 才有的四块能力：
> **偏好引擎、附件上传、右侧记忆面板，以及支撑它们的一组后端接口**。
> MemorySkills 走 Portal 的 MCP `read_memory` + 单条 REST 写入，接口面本身就窄。

- 对比基准：`dev` @ `7790035`（memorybear 0.2.4 / memoryskills 0.2.4 / core 0.1.3）
- 分析日期：2026-10-29

## 1. 能力矩阵

| 能力 | memorybear | memoryskills | 证据 |
|---|---|---|---|
| 首轮画像（`meta`） | ✅ | ✅ | skills `src/features/recall.ts:53-60` |
| 每轮自动召回 | ✅ 默认开 | ✅ 默认关 | 两边 `src/features/recall.ts` |
| `memory_search` | ✅ | ✅ | 两边 `src/features/tools.ts` |
| `memory_preferences` 工具 | ✅ | ❌ | bear `src/features/tools.ts:72-112` |
| 偏好自动注入（`preferenceMode: auto`） | ✅ | ❌ | bear `src/features/recall.ts:45-61` |
| 偏好上下文（前 N 条消息） | ✅ | ❌ | bear `src/dsh/session.ts` `recentContext` |
| 附件上传 + `files` 写入 | ✅ | ❌ | bear `src/features/write.ts:79-143` |
| 右侧栏"记忆"面板 | ✅ | ❌ | bear `src/features/panel.ts`、`src/client/panel.tsx` |
| 配置页 `tool` 开关 | ❌（有配置项，无表单项） | ✅ | bear `src/client/form-schema.ts:19-36` vs skills `:19-31` |
| 更新检查 | ✅ | ✅ | 两边 `src/features/update.ts` |
| 设置命名空间热刷新 | ✅ | ✅ | 两边 `src/client/index.tsx`（core `settings-refresh`） |
| 登录链接 / key 前缀校验 | ❌ | ✅ | skills `src/client/page.tsx:102,115` |
| 档位超时降级 | 仅超时降级 | 超时 + 429 降级 | bear `tools.ts:162-171` vs skills `tools.ts:104-113` |
| 写入串行化 / 配额错误提示 | ❌ | ✅ | skills `src/features/write.ts:62-90` |
| 助手回复截断 `maxAssistantChars` | ❌ | ✅ 默认 2000 | skills `src/config.ts:41` |

## 2. MemorySkills 侧缺失的功能接口

### 2.1 后端 HTTP 接口（根因）

`memorybear/src/services/api.ts:18-27` 注册了 8 个路由，`memoryskills/src/services/api.ts:16-19` 只有 2 个（MCP + write）。

| 缺失路由 | memorybear 用途 | skills 现状 |
|---|---|---|
| `POST /memory/preference/recall` | 偏好召回，请求头 `X-End-User-Other-Id` | ❌ 无 |
| `POST /memory/files/upload` | 附件上传换 `file_id` | ❌ 无 |
| `GET /dashboard/end_users?keyword=` | 取本人 `other_id`、记忆条数与标签 | ❌ 无 |
| `GET /memory/emotion-memory/query_emotion_overview` | 面板：近期情绪 | ❌ 无 |
| `GET /memory/emotion-memory/query_emotion_timeline` | 面板：情绪记录 | ❌ 无 |
| `GET /memory/analytics/community_graph` | 面板：记忆主题 | ❌ 无 |

**写入契约也不同**：memorybear 发送结构化消息数组，附件以 `files` 字段随消息写入
（`src/services/memorybear-client.ts:230-239`）；memoryskills 只发送一条渲染好的 transcript 字符串，
上限 8000 字符（`src/services/api.ts:89-91`、`src/services/transcript.ts:35-55`）。
因此附件能力不只是"少一个上传接口"，`/api/v1/memory/write` 的 payload 本身也不接受 `files`。

### 2.2 Host 侧客户端接口

`PortalClient`（`src/services/portal-client.ts:66-73`）目前仅三个方法：

```ts
readMemory(message: string, signal?: AbortSignal, options?: ReadMemoryOptions): Promise<string>;
writeMemory(cfg: ConfigSnapshot, key: string, message: string): Promise<unknown>;
reset(): void;
```

要对齐 memorybear，需要补充（前提是 Portal 有对应服务端能力）：

```ts
// packages/dsh-memoryskills/src/services/portal-client.ts
preferences(message: string, context: PreferenceContextMessage[], signal?: AbortSignal): Promise<Preference[]>;
otherId(signal?: AbortSignal): Promise<string>;          // 偏好接口需要的 X-End-User-Other-Id
upload(file: { data: Uint8Array; name: string; mediaType?: string }): Promise<string>;
insights(timeZone: string): Promise<Insights>;           // profile / overview / timeline / memory / communities
```

对应的宿主侧模块也缺失（对照 memorybear）：

| 缺失模块 | memorybear 位置 | 职责 |
|---|---|---|
| `features/panel.ts` | `src/features/panel.ts:24-46` | 注册 `GET /api/memorybear/insights` 路由，API key 不下发浏览器 |
| `services/payloads.ts` | `src/services/payloads.ts` | `endUserOtherId`、`memorySummary`、`communityCards`、`fileKind` |
| `dsh/session.ts` | `src/dsh/session.ts` | `recentContext`：偏好召回的前 N 条消息 |
| 附件解析逻辑 | `src/features/write.ts:79-143` | `resolveFiles`：读附件、按类型/大小过滤、上传、组装 `files` |

### 2.3 配置项与表单项

`memoryskills/src/config.ts:11-58` 缺失以下配置（括号内为 memorybear 默认值）：

| 配置项 | 默认 | 用途 |
|---|---|---|
| `preferenceMode` | `auto` | `auto` 每轮注入 / `tool` 注册 `memory_preferences` / `off` |
| `preferenceContextMessages` | `4` | 偏好召回附带的上下文条数 |
| `preferenceTimeoutMs` | `8000` | 偏好召回超时 |
| `attachments` | `images` | `none` / `images` / `all` |
| `maxAttachmentMB` | `20` | 单附件大小上限 |
| `uploadTimeoutMs` | `60000` | 上传超时 |
| `panel` | `true` | 右侧栏记忆面板开关 |
| `panelTimeoutMs` | `20000` | 面板单请求超时 |

`src/client/form-schema.ts` 也不含这些字段：memorybear 16 个可编辑字段，memoryskills 11 个。
文案侧同样缺整组面板键（`panelTitle`、`panelGroup`、`pf_*`、`emo_*` 等）：memorybear `zh.json` 100+ 键，
memoryskills 62 键。

### 2.4 客户端 UI

- 右侧栏记忆面板组件 `src/client/panel.tsx`（340 行）与面板样式（memorybear `styles.ts` 100 行 vs skills 50 行）
- 配置页"记忆面板"分组与"偏好引擎"分组（bear `page.tsx:238,241`）
- 附件写入下拉框（bear `page.tsx:217`）

## 3. 反向差异（skills 有、bear 没有，补齐时不要抹掉）

- 配置页的 `tool` 开关：skills `form-schema.ts:24`、`page.tsx:140`；bear 有 `config.tool` 但无表单项
- 登录跳转链接 `loginURL()` 与 `sk-mem-` 前缀校验：skills `page.tsx:102,115`
- 助手回复截断 `maxAssistantChars`（默认 2000）：skills `config.ts:41`
- 写入串行化 `writeChain` + 402/401/429 错误提示：skills `write.ts:62-90`
- `memory_search` 被 429 限流时降级到 `quick`：skills `tools.ts:104-113`
- MCP 会话失效自动重建一次：skills `portal-client.ts:143-146`

## 4. 补齐路线

### 阶段 0：不依赖 Portal 的项

| 项 | 改动位置 |
|---|---|
| 给 memorybear 配置页补 `tool` 开关 | bear `src/client/form-schema.ts`、`src/client/page.tsx`、`locale/*.json` |

### 阶段 1：偏好引擎（收益最高）

前置：Portal 提供偏好召回接口（MCP tool 或 REST `/api/v1/memory/preference/recall`），并能解析本人 `other_id`
（Portal 若已按 key 注入 `end_user_id`，可在服务端内部完成，不必下发）。

改动：

1. `src/services/api.ts`：新增偏好请求构造
2. `src/services/portal-client.ts`：新增 `preferences()`
3. `src/config.ts`：新增 `preferenceMode` / `preferenceContextMessages` / `preferenceTimeoutMs`
4. `src/features/recall.ts`：`preferenceMode === 'auto'` 时并行召回并注入
5. `src/features/tools.ts`：`preferenceMode === 'tool'` 时注册 `memory_preferences`
6. `src/services/render.ts`：新增 `renderPreferences`
7. `src/constants.ts`：`PREFERENCE_SECTION`、`PREFERENCE_MESSAGE_MAX_CHARS`
8. `src/client/form-schema.ts`、`page.tsx`、`locale/*.json`：偏好分组
9. `test/`：偏好召回与工具测试

### 阶段 2：附件上传与 `files` 写入

前置：Portal 提供文件上传接口，且 `/api/v1/memory/write` 接受 `files` 字段。

改动：

1. `src/config.ts`：`attachments` / `maxAttachmentMB` / `uploadTimeoutMs`
2. `src/services/api.ts`：上传请求构造（multipart）
3. `src/services/portal-client.ts`：`upload()`
4. `src/features/write.ts`：附件读取、类型/大小过滤、上传缓存、组装 `files`
5. `src/services/transcript.ts` / 写入 payload：从纯文本 transcript 扩展为带 `files` 的结构
6. `src/client/form-schema.ts`、`page.tsx`、`locale/*.json`：附件下拉框
7. `test/`：附件过滤、上传缓存、超限跳过

### 阶段 3：右侧记忆面板

前置：Portal 提供画像、记忆条数与标签、情绪总览、情绪时间线、主题社区五类查询，
或提供一个聚合接口。当前仅画像可通过 MCP `read_memory` 的 `meta` 档位拿到。

改动：

1. `src/services/api.ts`：面板查询路由
2. `src/services/portal-client.ts`：`insights(timeZone)`
3. `src/services/payloads.ts`：数据整形
4. `src/features/panel.ts`：注册 `GET /api/memoryskills/insights`
5. `src/constants.ts`：`INSIGHTS_PATH`
6. `src/client/panel.tsx`、`styles.ts`、`locale/*.json`、`src/client/index.tsx`：面板组件与注册
7. `src/config.ts`：`panel` / `panelTimeoutMs`
8. `test/`：面板分区失败降级

## 5. 结论

- **可以立刻做**：memorybear 配置页补 `tool` 开关。
- **不能靠搬代码补齐**：偏好、附件、面板在 MemorySkills 侧依赖 Portal 的接口能力，搬运 host 代码没有意义。
- **推荐顺序**：偏好引擎 → 附件上传 → 记忆面板。画像能力已经可用（`meta` 档位），是唯一现成的面板数据源。
