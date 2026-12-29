# DSH 0.4.0-rc.1 兼容性整理设计

## 目标

两个插件 `@redbearai/dsh-memorybear` 与 `@redbearai/dsh-memoryskills` 以 DSH `0.4.0-rc.1` 为当前兼容目标，消除已确认的兼容债，并移除与 DSH 内置插件更新能力重复的自建更新检查。

## 设计

### 1. 显式声明 DSH 兼容范围

两个插件包的 `package.json` 在 `engines` 中增加：

```json
"dsh": "^0.4.0-rc.1"
```

保留 Node 引擎要求。共享包 `@redbearai/dsh-memory-core` 不是 DSH 插件，不声明 `engines.dsh`。

### 2. Client 服务注入键使用冒号

两个插件的 Client 入口 `inject` 数组把旧式关联服务键改为新式键：

- `remote.credentials` -> `remote:credentials`
- `remote.settings` -> `remote:settings`

属性访问仍保持 `ctx.remote.credentials` 与 `ctx.remote.settings`。

### 3. 会话历史读取迁移到异步 API

DSH 0.4 中 `Session.eventAt()` 与同步快照读取已弃用，改用 `Session.readEvents()`。

- 共享结构类型 `Session` 用 `readEvents(fromSeq?, toSeqExclusive?) => Promise<readonly SessionEvent[]>` 替换 `eventAt` 与 `seq`。
- `hasProfileMessage` 改为异步函数，读取完整事件快照后逆序查找当前插件注入的画像消息。
- MemoryBear 的 `recentContext` 改为异步函数，读取完整事件快照后逆序重建最近上下文。
- 两个插件的 `agent/pre-step` 监听器相应 `await` 上述调用。
- 单测中的 fake session 提供异步 `readEvents()`。

### 4. 移除自建更新检查

DSH 0.4 的插件页已内置从 registry 安装的第三方组合包版本检查与更新操作，并提供兼容性、注册表顺序、Git 目标与失败恢复处理。插件不再自行请求 npm registry，也不在配置页展示重复的更新横幅或“自动检查新版本”开关。

移除范围：

- `@redbearai/dsh-memory-core` 的 `update.ts`、`client/update.ts` 及其导出与测试。
- 两个插件的 `features/update.ts`、Host 路由 `UPDATE_PATH`、配置字段 `updateCheck`、配置页表单字段与更新横幅。
- 对应样式、中英文案、单测中的更新路由断言。
- README 与差异文档中的自建更新检查描述，改为说明更新由 DSH 插件页处理。

已有 profile 中遗留的 `updateCheck` 配置值无需迁移：Schemastery 对未声明字段保持忽略/透传，不会导致插件加载失败。

## 验证

- 全局搜索确认不再存在 `eventAt`、`UPDATE_PATH`、`updateCheck`、`loadUpdateStatus`、`createUpdateChecker` 等旧引用。
- 执行构建、TypeScript 类型检查和全部包测试。
- 不安装插件、不改 profile、不创建 Git 提交。
