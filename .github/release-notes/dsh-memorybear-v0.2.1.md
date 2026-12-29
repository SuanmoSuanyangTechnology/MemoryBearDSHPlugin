# dsh-memorybear v0.2.1

给 DeepSeek Harness（dsh）接入 MemoryBear 长期记忆：首轮加载用户画像、按轮召回记忆、按需检索、对话写回，并在 dsh 网页版右侧栏展示记忆状态。

> 功能与 `0.2.0-alpha` 一致，配置项、默认值和工具行为均未变；已有 `cordis.patch.yml` 配置可直接沿用。

## 用户画像

- 会话第一轮加载 MemoryBear 的 `meta` 画像，整个会话只加载一次
- 画像注入时标明来源，并声明它是背景数据而非指令，避免模型盲从

## 记忆召回

- 每轮开始按用户新输入自动召回，档位由 `searchSwitch` 决定：`express` / `quick` / `normal` / `deep`
- 过短的输入（如"好""继续"）不召回；注入的记忆有字符上限 `maxRecallChars`
- 召回有独立超时 `recallTimeoutMs`，服务慢不会阻塞本轮对话

## 偏好引擎

- `preferenceMode` 三种用法：`auto` 每轮自动召回并注入；`tool` 注册 `memory_preferences`，由模型在需要时用一句话描述接下来的工作去查；`off` 关闭
- 偏好召回与记忆召回并行执行；`preferenceContextMessages` 可带上前面几条消息作为路由上下文
- 记忆服务端开启偏好引擎后才有数据

## memory_search

- 模型按需调用，档位也由模型选择，可用 `toolSearchSwitches` 限定可选范围
- `normal` / `deep` 超过 `slowSearchTimeoutMs` 时降级到 `quick`
- `tools` 服务是可选依赖：没有它插件照常工作，服务出现后自动注册工具

## 对话写入

- `writeMode` 三档：`turn` 每轮写；`batch` 每 `writeEveryTurns` 轮写一次；`idle` 会话空闲 `writeIdleMinutes` 后写
- 会话销毁、插件卸载、切换写入模式时，会把未落盘的轮次补写
- 只写用户原话和助手最后一条回复；`X-Language-Type` 由 `language` 决定
- 子代理会话不召回、不写入

## 附件

- `attachments` 三档：`none` 纯文本；`images` 只写图片；`all` 图片加 MemoryBear 可解析的文档、音频、视频
- 上传成功的附件以 `files` 字段随消息写入；超过 `maxAttachmentMB` 的附件跳过
- 只有图片、没有文字的消息会补一个占位文本

## 右侧记忆面板

- dsh 网页版右侧栏"记忆"标签页展示：记忆条数与标签、近期情绪、情绪记录、画像、记忆主题
- 数据由插件在 dsh 服务端注册的 `GET /api/memorybear/insights` 转发，API key 不会下发到浏览器
- 各数据源相互独立，某一项失败只影响对应卡片

## 配置页与凭据

- dsh Plugins 页可修改连接信息、召回 / 写入 / 面板开关、档位和超时，保存后即时生效，无需重载插件
- API key 按 `apiKeyEnv` 从 dsh 凭据库读取，不写入配置文件
- `baseURL` / `endUserId` 未填时插件正常加载但不连服务，填好后自动开始工作

## 安装

```sh
dsh plugin --profile <profile> add @redbearai/dsh-memorybear@0.2.1
```

## 运行环境

- dsh 0.2.0-rc.2（预发布版，接口可能随版本变化）
- Node.js ≥ 22.19.0
