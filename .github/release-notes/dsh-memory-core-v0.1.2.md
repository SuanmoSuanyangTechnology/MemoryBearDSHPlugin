# dsh-memory-core v0.1.2

`@redbearai/dsh-memory-core` 是 MemoryBear 两个 dsh 插件的内部共享包，本身不是 dsh 插件，不需要也不应该单独安装；安装 `@redbearai/dsh-memorybear` 或 `@redbearai/dsh-memoryskills` 时会自动装上。

## 新增

### Host 半边（`@redbearai/dsh-memory-core`）

- `compareVersions` / `isNewerVersion`：支持 `0.x.y` 与 prerelease 后缀的语义化版本比较；无法解析的版本按相等处理，避免误报更新
- `createUpdateChecker`：只读 npm registry `latest` 标签的版本检查器，成功结果缓存 24 小时、失败结果缓存 5 分钟，带超时且从不抛错
- `UpdateStatus`：当前版本、最新版本、是否有更新、安装 spec、检查时间与错误信息

### 浏览器半边（`@redbearai/dsh-memory-core/client`）

- `loadUpdateStatus`：读取插件注册的更新状态路由，失败或路由缺失时静默返回 `undefined`
- `updateCommand`：生成"先卸载再安装指定版本"的升级命令
- `copyText`：优先用 Clipboard API，旧浏览器回退到 `textarea` + `execCommand`

## 构建产物

- `lib/index.js` — Host 半边，单个 ESM 文件
- `lib/client.js` — 浏览器半边，lazy-CJS bundle
- `lib/types/**/*.d.ts` — 两半边的类型声明

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
