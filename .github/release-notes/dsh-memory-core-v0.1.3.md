# dsh-memory-core v0.1.3

`@redbearai/dsh-memory-core` 是 MemoryBear 两个 dsh 插件的内部共享包，本身不是 dsh 插件，不需要也不应该单独安装；安装 `@redbearai/dsh-memorybear` 或 `@redbearai/dsh-memoryskills` 时会自动装上。

## 新增

### 浏览器半边（`@redbearai/dsh-memory-core/client`）

- `refreshSettingsNamespace`：热安装插件后读取 Host 的 settings 文档，把指定命名空间折进浏览器端共享的表单镜像；缺少 `remote.settings`、请求失败或被拒绝时静默返回，交给常规失效流程兜底
- 类型补充：`SettingsNamespaceView`、`SettingsDescribeFace`；`ConfigFormsService` 新增 `describe()`，`RemoteService` 新增 `settings.describe()`

## 构建产物

- `lib/index.js` — Host 半边，单个 ESM 文件
- `lib/client.js` — 浏览器半边，lazy-CJS bundle
- `lib/types/**/*.d.ts` — 两半边的类型声明

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
