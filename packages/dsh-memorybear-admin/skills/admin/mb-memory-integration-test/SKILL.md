---
name: mb-memory-integration-test
description: 用专用测试用户写入合成记忆，核对写入记录、同步召回和编码偏好，逐项报告接入结果。
whenToUse: 用户要端到端验证记忆写入和回读、排查接入是否生效，并愿意在当前空间保留测试数据时使用。
---

# 记忆接入验证

先告知用户：本次验证会写入测试数据，部分召回策略还会创建检索展示记录。只操作当前 API Key 绑定的一个工作空间，绝不透露、复述或索要完整 API Key。任何带 `confirm` 的工具都先用实际参数调用并省略 `confirm`。列出实际调用的预览工具名、返回的 `dry_run: true`、目标和影响，等用户明确回复“确认”，才以完全相同的参数加 `confirm: true` 执行。改动参数须重新预览并确认。

1. **选定测试身份。** 推荐使用专用外部标识 `other_id`，例如 `itest-<date>-<rand>`。先用 `mb_admin_end_user_mapping` 传该 `other_id` 精确查询。新标识若已占用，换一个随机后缀再查。新建时用 `mb_admin_end_user_create` 仅传 `other_id`，按上述流程确认，记录返回的用户 ID。创建按外部标识新建或复用。若用户指定已有测试账号，直接从映射取 `end_user_id`。用 `mb_admin_end_user_info` 传此内部 UUID，核对实际用户；已归并到非测试用户或无法核实时停止写入。后续保留这对内外标识。
2. **写入可核对的样本。** 从宿主 time-context 记录展示时区（默认 `Asia/Shanghai`）的本地日期和开始时刻。缺失时注明所用本机时钟，或说明时区并请用户提供当地时刻。给本轮生成唯一的项目名和随机验收码。预先记下预期答案。准备 2–3 条合成记忆，例如「本轮项目〈项目名〉的验收码是〈验收码〉」和「我在〈项目名〉中写 Python 测试时偏好 pytest 参数化，测试用例 ID 用中文」。将每条分别放入一项 `{role: "user", content: "…"}`，用一次 `mb_admin_memory_write` 传内部 `end_user_id` 和 `messages` 数组，预览并确认。省略 `identity_features`，避免身份匹配触发归并。RAG 写入同步返回，Neo4j 返回的 `task_ids` 只代表已受理。
3. **核验写入可见性。** 写入状态接口已在服务 v0.3.10 下线，无法按任务 ID 轮询。改用只读的 `mb_admin_memory_display_written`，传内部 `end_user_id`、`start_time`（本轮开始）、`end_time`（本次查询时刻）、`page: 1`、`pagesize: 20`。两个时刻均传带偏移的 ISO 8601，同时传 `timezone`。复查时从同一时钟取得新的截止时刻。核验记录抄录 `resolved_window` 返回的本地 ISO 起止值或对应毫秒数，禁止手算 epoch 毫秒。按展示内容与本轮样本核对，记录可匹配的条目 ID。尚未出现时每 10 秒再查一次，合计最多 6 次。超时写明最后检查时间和可见结果。受理后或写入结果不明时先查证，避免重复提交。
4. **验证同步召回。** 用 `mb_admin_memory_read_sync` 传同一内部 `end_user_id`、`search_switch: "normal"` 和 `message`，例如「〈项目名〉的验收码是什么？」。问题中仅给项目名，将预期验收码留作独立对照。单用户测试省略 `end_user_ids`。所有策略都须预览并确认：`normal`、`deep`、`quick`、`express`、`community` 可留下召回卡片，`recent`（别名 `conv`）及 `meta` 也走同一确认门。检查 `answer` 是否答对验收码，查看 `intermediate_outputs` 是否提供匹配依据，分别记录。
5. **验证两种偏好查询。** 先用 `mb_admin_end_user_mapping` 精确核对测试账号的 `other_id`。仅预览建号不会创建映射。映射为空时报告“用户不存在或无映射”，跳过两项偏好召回。查到对应用户后再执行以下只读查询。用 `mb_admin_preference_recall` 传外部 `other_id` 和 `current_user_message`（如「为〈项目名〉编写 Python 测试」），用 `mb_admin_preference_recall_full` 仅传同一 `other_id`。工具将外部标识置于 `X-End-User-Other-Id`。分别记录 `count` 和 `preferences` 中有无预期的编码偏好。全量结果可含 `preference_prompt`。零条是有效响应，此时将接口调用记为通过，偏好命中记为未观察到。
6. **逐项交付。** 输出下表，每个检查项一行。已核实的结果填“通过”或“失败”；异步结果尚不可见填“待验证”，未获确认填“未执行”。服务 API 没有删除终端用户或清理测试记忆的接口，需清理时凭测试账号和本轮时间窗到管理后台处理。仅在确实需要将重复测试身份归于同一测试账号时建议合并，合并会保留数据。

| 检查项 | 预期 | 实际证据 | 结果 |
|---|---|---|---|
| 用户映射 | 内部 UUID 对应专用测试身份 | | |
| 记忆写入 | 同步成功或异步受理 | | |
| 写入展示 | 看见本轮样本 | | |
| 同步回读 | 答对本轮验收码 | | |
| 任务相关偏好 | 查询成功并核对预期偏好 | | |
| 全量活跃偏好 | 查询成功并核对预期偏好 | | |
