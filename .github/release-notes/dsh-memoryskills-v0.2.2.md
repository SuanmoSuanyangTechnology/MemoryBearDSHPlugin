# dsh-memoryskills v0.2.2

修复插件安装后 dsh Plugins 页里配置页不出现的问题。配置项、默认值和工具行为均未变，已有 `cordis.patch.yml` 配置可直接沿用。

## 本次修复

- 配置页改为与官方 bundle 配置页一致的方式注册：客户端模块存在即注册，不再额外校验命名空间是否由 Host 提供
- 热安装插件后配置页立即出现，不再需要等浏览器端的设置镜像刷新或重载页面
- 客户端页面测试同步改为断言安装后直接注册

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memoryskills@0.2.2
```

从 0.2.1 升级：把 `0.2.2` 填进 `dsh plugin add` 或桌面端插件页的"包名或地址"即可，配置无需改动。

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
