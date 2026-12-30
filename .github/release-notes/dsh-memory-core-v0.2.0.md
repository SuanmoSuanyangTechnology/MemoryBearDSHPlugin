# dsh-memory-core v0.2.0

`@redbearai/dsh-memory-core` 是 MemoryBear 两个 dsh 插件的内部共享包，本身不是 dsh 插件，不需要也不应该单独安装；安装 `@redbearai/dsh-memorybear` 或 `@redbearai/dsh-memoryskills` 时会自动装上。

本次为适配 dsh 0.4.0-rc.1 的破坏性更新。

## 兼容性变更

- `Session` 类型改用异步 `readEvents()`，移除对已弃用 `eventAt()` / `seq` 的依赖
- `hasProfileMessage` 改为异步函数
- 客户端服务注入键使用新式写法：`remote.credentials` → `remote:credentials`，`remote.settings` → `remote:settings`
- 移除自建更新检查相关模块与导出（`update.ts`、`client/update.ts` 及更新检查辅助函数），由 dsh 插件页内置的版本检查与更新操作接管

## 构建产物

- `lib/index.js` — Host 半边，单个 ESM 文件
- `lib/client.js` — 浏览器半边，lazy-CJS bundle
- `lib/types/**/*.d.ts` — 两半边的类型声明

## 运行环境

- dsh 0.4.0-rc.1（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
