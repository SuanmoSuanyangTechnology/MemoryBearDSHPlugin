# dsh-memoryskills v0.3.0

适配 dsh 0.4.0-rc.1，并扩展右侧栏“记忆”面板、多模态写入与 Agent 工具。

## 兼容性变更

- `engines.dsh` 要求 `^0.4.0-rc.1`，不再兼容 dsh 0.2.x / 0.3.x
- 客户端服务注入键改为 `remote:credentials` / `remote:settings`
- 会话历史改用异步 `readEvents()` 读取
- 移除自建更新检查与 `updateCheck` 配置；更新统一由 dsh 插件页处理

## 新增

- 右侧栏“记忆”面板：用户画像、摘要与洞察、兴趣分布、短期记忆与 memos、工作记忆、人格规则、永久记忆和活动流
- 工作记忆：会话选择、消息分页、附件信息展示，支持图片预览与音视频播放
- 人格规则：维度统计、生效/待确认词条详情加载，支持确认、拒绝、编辑、删除、恢复
- 永久记忆：配额、列表与取消永久标记
- 附件写入：支持图片、文档、音频、视频上传后通过 MCP `write_memory(files)` 写入
- 配置页写入额度卡片，新增 `attachments`、`maxAttachmentMB`、`panel`、`panelTimeoutMs` 配置项
- 新增 Agent 工具 `memory_short_term`、`memory_work`
- Host 写操作代理 `POST /api/memoryskills/actions`
- 修复深色主题下保存按钮文字对比度问题，改进面板整体样式

## 依赖

- 依赖 `@redbearai/dsh-memory-core@0.2.0`，安装本插件时会自动带上

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memoryskills@0.3.0
```

从 0.2.4 升级：把 `0.3.0` 填进 `dsh plugin add` 或桌面端插件页的“包名或地址”即可；已有配置项向后兼容。

## 运行环境

- dsh 0.4.0-rc.1（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
