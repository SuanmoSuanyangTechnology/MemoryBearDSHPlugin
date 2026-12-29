# dsh-memory-core v0.1.1

`@redbearai/dsh-memory-core` 是 MemoryBear 两个 dsh 插件的内部共享包，本身不是 dsh 插件，不需要也不应该单独安装；安装 `@redbearai/dsh-memorybear` 或 `@redbearai/dsh-memoryskills` 时会自动装上。

## Host 半边（`@redbearai/dsh-memory-core`）

- Cordis / dsh 宿主的结构化类型
- 从 dsh 凭据库解析 API key（启动环境、`.credentials.yaml`、`.env`）
- 消息工具：文本提取、区分用户与插件注入的消息、附件处理
- `defineTool`：不依赖 `@deepseek-ai/dsh-tools` 注册工具，避免与宿主的 tools 服务冲突
- `buildApiUrl` / `normalizeBaseUrl`：插件路由拼接与 base URL 归一化

## 浏览器半边（`@redbearai/dsh-memory-core/client`）

- dsh web 客户端服务的结构化类型（`configForms`、`credentials`、`slots`、`locale`、`remote`）
- 通用表单字段 schema、解析与格式化
- 两个插件 Plugins 配置页共用的 `ConfigController`
- `fill` 占位符工具

## 构建产物

- `lib/index.js` — Host 半边，单个 ESM 文件
- `lib/client.js` — 浏览器半边，lazy-CJS bundle
- `lib/types/**/*.d.ts` — 两半边的类型声明

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
