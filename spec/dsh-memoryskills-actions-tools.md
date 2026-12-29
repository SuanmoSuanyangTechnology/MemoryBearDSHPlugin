# dsh-memoryskills 第二阶段扩展设计

## 目标

在第一阶段只读面板、附件写入和额度展示的基础上，补齐人格规则/永久记忆的写操作，并为 Agent 增加短期记忆与工作记忆的按需读取工具。API key 继续只留在 Host 侧。

## Host 写操作代理

新增 `POST /api/memoryskills/actions`（仅 `connection` 可用时注册），请求体为 `{ action, ...params }`，按白名单分发：

- `personality-confirm`: `entry_id`、`ai_interaction_rule`、`applicable_scope`
  -> `POST /api/v1/memory/ai-personality/pending/entries/{entry_id}/confirm`
- `personality-reject`: `entry_id`、`batch_id`
  -> `POST .../pending/entries/{entry_id}/reject`
- `personality-update`: `entry_id`，可选 `ai_interaction_rule`、`applicable_scope`（至少一个）
  -> `POST .../entries/{entry_id}`
- `personality-delete`: `entry_id`
  -> `DELETE .../entries/{entry_id}`
- `personality-restore`: `entry_id`
  -> `POST .../entries/{entry_id}/restore`
- `permanent-unmark`: `node_id`（匹配 `^[a-zA-Z0-9:_-]+$`）
  -> `PATCH /api/v1/memory/value-ranking/permanent-memories/{node_id}`

校验参数后由 Host 使用 `sk-mem-` Bearer 调用 Portal；Node 端不发送 Origin，可通过 Portal 的 Origin 校验。返回 `{ ok: true, data }` 或非 2xx `{ ok: false, error }`。

`PortalClient` 增加通用 `mutateData(cfg, key, method, path, body?, options?)`，支持 `POST` / `PATCH` / `DELETE`，复用统一信封解析与错误类型。

## 面板写操作

- 人格规则页：
  - 待确认条目提供规则/适用范围输入框，以及 Confirm / Reject 操作。
  - 已有人格规则提供编辑保存和删除；带删除状态/标记的条目提供恢复。
  - 操作成功后刷新当前页签，失败展示错误。
- 永久记忆页：
  - 每条提供“取消永久标记”操作（浏览器二次确认），成功后刷新列表与配额。
- 所有操作通过 Host `/api/memoryskills/actions`，浏览器不接触 API key。

## Agent 工具

在现有 `tool` 开关打开时同时注册：

- `memory_short_term`
  - 可选参数：`scope` (`current|ended`)、`date_type` (`all|dated|undated`)、`limit` (1-20，默认 5)
  - 调用 `/api/v1/memory/short/short_term` 与 `/api/v1/memory/short/memos`，输出短期检索摘要与 memo 列表文本。
- `memory_work`
  - 可选参数：`conversation_id`、`limit` (1-20，默认 10)
  - 不传 `conversation_id`：返回来源统计和最近工作记忆会话列表。
  - 传 `conversation_id`：返回会话消息摘要及会话洞察（主题、摘要、问题、要点、评分）。
- 两个工具只读、`isConcurrencySafe` 返回 `true`，结果以 `{ text: string }` 返回并渲染为文本块。
- `tool` 为 false 时不注册任何 MemorySkills 工具；设置变更通过现有 `sync()` 重新注册。

## 验证

- Host actions 路由：人格确认/拒绝/删除/恢复、取消永久标记的参数校验与转发，错误响应。
- Agent 工具：`memory_short_term`、`memory_work` 的参数与输出，`tool=false` 时全部不注册。
- 客户端面板：侧栏注册与现有控件回归，类型检查与全量测试通过。
- 不安装插件、不改 profile、不创建 Git 提交。
