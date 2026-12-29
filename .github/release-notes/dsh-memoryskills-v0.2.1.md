# dsh-memoryskills v0.2.1

给 DeepSeek Harness（dsh）接入 MemorySkills 长期记忆：用户用邮箱验证码登录 Portal 后拿到一个 `sk-mem-` key，插件只需要 Portal 地址和这个 key，workspace 与 `end_user_id` 由 Portal 注入。

> 功能与 `0.2.0-alpha` 一致，配置项、默认值和工具行为均未变；已有 `cordis.patch.yml` 配置可直接沿用。

## 登录与凭据

- Portal 地址可配，默认 `https://memoryskills.redbearai.com`
- `sk-mem-` key 按 `apiKeyEnv` 从 dsh 凭据库读取，不写入配置文件
- 配置页校验 key 前缀，非 `sk-mem-` 的 key 拒绝保存
- key 缺失或格式不对时只告警，插件照常加载

## 用户画像

- 会话第一轮加载画像（`profile` 默认开启），整个会话只加载一次
- 画像注入时标明来源，并声明它是背景数据而非指令

## 记忆召回

- `recall` 默认关闭；开启后每轮按 `searchSwitch` 自动召回
- 过短的输入（如"好""继续"）不召回；注入的记忆有字符上限 `maxRecallChars`
- 召回有独立超时 `recallTimeoutMs`，Portal 慢不会阻塞本轮对话

## memory_search

- 基于 Portal 的 MCP `read_memory`，由模型按需调用
- 档位 `express` / `quick` / `normal` / `deep` 由模型选，可用 `toolSearchSwitches` 限定
- `normal` / `deep` 超时后降级到 `quick`；MCP 会话失效时会重新初始化一次
- `tools` 服务是可选依赖：没有它插件照常工作，服务出现后自动注册工具

## 对话写入

- `writeMode` 三档：`turn` 每轮写；`batch`（默认）每 `writeEveryTurns` 轮写一次；`idle` 会话空闲 `writeIdleMinutes` 后写
- 会话销毁、插件卸载、切换写入模式时，会把未落盘的轮次补写
- 写成带时间标签的 transcript；超过 8000 字符会拆分，助手回复按 `maxAssistantChars` 截断
- 子代理会话不召回、不写入

## 配置页

- dsh Plugins 页可修改 Portal 地址、`sk-mem-` key、画像 / 召回 / 写入开关、写入模式与档位
- 保存后即时生效，无需重载插件

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memoryskills@0.2.1
```

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
