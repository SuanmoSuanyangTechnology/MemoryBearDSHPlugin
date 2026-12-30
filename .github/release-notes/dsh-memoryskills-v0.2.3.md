# dsh-memoryskills v0.2.3

新增"检查更新"：启动和打开配置页时查询 npm registry，发现新版本只在配置页和日志里提示，不会自动安装，也不会改动任何文件。

## 更新检查

- 新增 `updateCheck` 配置项，默认开启；关闭后不再请求 registry
- 插件启动时检查一次，打开配置页时再检查一次；成功结果缓存 24 小时，失败结果缓存 5 分钟，不会反复打 registry
- 只请求 `https://registry.npmjs.org/@redbearai/dsh-memoryskills/latest` 读取版本号，5 秒超时；网络失败静默处理，不影响插件其余功能
- 发现新版本时配置页顶部显示当前版本与最新版本，并提供"复制更新命令"按钮；复制内容是先卸载再安装指定版本的命令，`PROFILE` 需替换为实际 profile 名
- 日志里输出一次升级提示，同一版本只提示一次
- 配置页新增"更新"分组，可随时开关

## 依赖

- 依赖 `@redbearai/dsh-memory-core@0.1.2`，安装本插件时会自动带上

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memoryskills@0.2.3
```

从 0.2.2 升级：把 `0.2.3` 填进 `dsh plugin add` 或桌面端插件页的"包名或地址"即可；配置项和默认值向后兼容，无需改动。

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
