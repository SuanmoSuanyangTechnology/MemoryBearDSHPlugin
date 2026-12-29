# dsh-memoryskills 扩展设计（第一阶段）

## 目标

把 MemorySkills `release/v0.0.8` 已提供的新能力接入 `@redbearai/dsh-memoryskills`，同时保持 API key 只在 Host 侧使用：

- 右侧栏只读“记忆”面板：用户画像/概览、短期记忆与 memos、工作记忆、人格规则、永久记忆、活动流。
- 配置文件页显示写入额度。
- 对话写入支持 DSH 附件（图片/文档/音频/视频），通过 MemorySkills 上传接口 + MCP `write_memory(files)` 写入。

不包含写操作类面板按钮（取消永久标记、确认/拒绝人格规则）和额外 Agent 工具，留待后续阶段。

## Host 侧

### 1. 配置

在 `src/config.ts` 增加 volatile 字段：

- `attachments`: `none | images | all`，默认 `images`
- `maxAttachmentMB`: 数字，默认 `1`（MemorySkills 默认单文件上限约 1000 KiB）
- `panel`: 布尔，默认 `true`
- `panelTimeoutMs`: 数字，默认 `20000`

对应表单项 `src/client/form-schema.ts` 增加 `attachments`、`maxAttachmentMB`、`panel`。

### 2. Portal 客户端

`src/services/api.ts` 集中维护路径与请求构造：

- 保留 MCP read 与 REST 文本 write。
- 增加 MCP `write_memory`（带 `files` 时使用）、`GET` 请求构造、上传路径与面板各只读端点路径。

`src/services/portal-client.ts` 扩展：

- `readMemory` 复用通用 MCP `callTool`；会话失效时重建一次。
- `writeMemory(cfg, key, message, files?)`：无附件走 REST `/api/v1/memory/write`；有附件走 MCP `write_memory`，参数 `{ message, files }`。
- `uploadFile(cfg, key, data, name, mediaType?)`：`POST /api/v1/memory/files/upload` multipart，Bearer `sk-mem-`，返回 `data.file_id`。
- `getData(cfg, key, path, options?)`：GET Portal 只读端点，解析统一信封，返回 `data`；兼容工作记忆 `code: 0`。

### 3. 附件写入

- `src/services/attachments.ts`：按文件名/媒体类型映射 `image/document/audio/video`，提供 `fileKind`。
- `src/features/write.ts` 收集每轮用户消息的文本与附件块：
  - 文本为空但有附件时使用 `attachmentPlaceholder`。
  - 每个批次汇总附件；读取 `ctx.get('attachments')`（缺失时仅写文本并告警）。
  - 图片用 `readImage`，文件用 `readFileStream`；超过 `maxAttachmentMB`、类型不支持、上传失败的文件逐个告警跳过。
  - 单次写入附件上限 8 个；上传结果按 `portalURL|attachmentId` 缓存 `file_id`。
  - 批次渲染为多条 transcript 时，附件附加到第一条消息。
  - 有附件时通过 MCP `write_memory` 写入，其它消息仍走 REST 文本写入。

### 4. Host 面板代理与额度

`src/features/panel.ts` 注册 `GET /api/memoryskills/insights`（仅 `connection` 可用时），API key 不离开 Host：

- `section=quota` -> `GET /api/write-quota`
- `section=overview` -> 并行 `user/info`、`user_summary`、`memory_insight`、`interest_distribution`
- `section=short` -> 并行 `short/short_term`、`short/memos`（当前/已结束、日期类型、分页）
- `section=work` -> 并行 `work/sources`、`work/conversations`
- `section=work-messages` -> `work/messages`（透传 `conversation_id`、分页/筛选）
- `section=work-detail` -> `work/detail`（独立较长超时）
- `section=personality` -> 并行 `ai-personality`、`ai-personality/pending`
- `section=permanent` -> `value-ranking/permanent-memories`
- `section=activity` -> `memory-display/all`（带用户时区、分页）

`section` 使用白名单；`panel=false` 时除 `quota` 外面板端点返回 404。返回统一 `{ configured, ... }`，部分并行请求允许单独失败。

## Client 侧

- `src/client/index.tsx` 可选注入 `sidebarRightTabs`，注册 `memoryskills` tab 类型及 `sidebar.right.pane.tab` slot。标题由配置页同一 locale 命名空间提供。
- `src/client/panel.tsx` 实现只读面板，分页签：概览（画像 + 摘要 + 洞察）、短期记忆/memos、工作记忆（来源 + 会话 + 消息 + 摘要）、人格规则、永久记忆、活动流。
- 画像渲染兼容旧字段、新字段与 `meta_data.domain_specific_info` 特殊场景。
- `src/client/constants.ts` 增加 `PANEL_ID` 与 `INSIGHTS_PATH` 导出。
- 配置页 `src/client/page.tsx` 增加写入额度卡片，调用 `INSIGHTS_PATH?section=quota`，仅在已配置时加载。

## 样式与文案

- `src/client/styles.ts` 增加面板、额度卡片与内部分组样式。
- `en.json` / `zh.json` 增加配置项、额度与面板文案；面板文本通过 `t()` 渲染。

## 验证

- 单测覆盖：附件上传 + MCP 写入参数、额度代理路由、面板代理白名单/缺少配置响应、客户端注册 panel 与额度渲染。
- `pnpm run typecheck`、`pnpm test` 通过。
- 不安装插件、不改 profile、不创建 Git 提交。
