# dsh-memorybear v0.3.0

适配 dsh 0.4.0-rc.1，并修复用户画像展示与偏好召回相关问题。

## 兼容性变更

- `engines.dsh` 要求 `^0.4.0-rc.1`，不再兼容 dsh 0.2.x / 0.3.x
- 客户端服务注入键改为 `remote:credentials` / `remote:settings`
- 会话历史改用异步 `readEvents()` 读取
- 移除自建更新检查与 `updateCheck` 配置；更新统一由 dsh 插件页处理，遗留的 `updateCheck` 配置值会被忽略

## 修复

- 右侧栏“用户画像”仅有 `description`、没有结构化字段时不再显示空白
- 画像注入清理内联 XML 标签，并与 `intermediate_outputs` 中的字段按值去重
- 缺少 `other_id` 时增加 5 分钟负缓存，偏好召回直接返回空列表，不再每轮请求 `/dashboard/end_users` 或刷警告

## 依赖

- 依赖 `@redbearai/dsh-memory-core@0.2.0`，安装本插件时会自动带上

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memorybear@0.3.0
```

从 0.2.4 升级：把 `0.3.0` 填进 `dsh plugin add` 或桌面端插件页的“包名或地址”即可；配置项和默认值向后兼容，`updateCheck` 可以保留但不再生效。

## 运行环境

- dsh 0.4.0-rc.1（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
