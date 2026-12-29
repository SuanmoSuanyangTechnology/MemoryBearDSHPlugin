# dsh-memoryskills v0.2.4

修复热安装插件后配置页停留在加载状态的问题：安装完成会自动刷新设置，不用手动重载页面。

## 本次更新

- 客户端新增 `remote.settings` 依赖，并在 `plugin-manager/changed` 事件后重新读取本插件的 settings 命名空间
- 客户端模块加载时先尝试刷新一次；表单已可用时直接跳过，不做多余请求
- 并发刷新会去重，读取失败或被拒绝时静默处理，仍由常规失效流程兜底
- 配置项、默认值和工具行为均未变，已有 `cordis.patch.yml` 配置可直接沿用

## 依赖

- 依赖 `@redbearai/dsh-memory-core@0.1.3`，安装本插件时会自动带上

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memoryskills@0.2.4
```

从 0.2.3 升级：把 `0.2.4` 填进 `dsh plugin add` 或桌面端插件页的"包名或地址"即可。

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
