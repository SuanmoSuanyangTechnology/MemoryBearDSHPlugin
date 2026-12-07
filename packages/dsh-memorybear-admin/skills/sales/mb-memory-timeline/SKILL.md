---
name: mb-memory-timeline
description: 只读对齐用户会话、来源消息、记忆写入展示与情绪日期，按真实可见的时间重建变化过程。
whenToUse: 用户想追溯一名终端用户在某段时间的互动、记忆与情绪变化，或分辨补录和实际对话时间时使用。
---

# 用户记忆时间线

只读查询当前 API Key 绑定的工作空间。管理员可查看空间内任一用户的完整记忆，包括姓名、昵称、具体事实、家庭和地点、健康情况、原话及原文片段。时间线可直接引用相关人物和原始消息以说明变化，表格可为易读性使用简称。不得索取、展示或复述完整 API Key、令牌或其他凭据。

1. 用 `mb_admin_end_user_mapping` 核对 `other_id` 或 `end_user_id`，后续所有查询限定为同一 UUID。先从宿主 time-context 取得展示时区（默认 `Asia/Shanghai`）的当前日期和时刻。headless 缺少上下文时，用可用的本机时钟并注明来源，或说明时区并向用户核实本地日期和截止时刻。默认取含今天的最近 30 个本地日，截至当前时刻。完整日传 ISO 日期 `YYYY-MM-DD`，精确截止时刻传带偏移的 ISO 8601 日期时间；窗口查询同时传 `timezone`。
2. 用 `mb_admin_memory_work_conversations`（`end_user_id`、`page`、`pagesize`）分页列活跃会话。用每个返回的 `items[].id` 作为 `conversation_id` 调 `mb_admin_memory_work_messages`，传同一 UUID、ISO 起止值 `start_date`、`end_date`、`timezone` 及分页参数。消息按 `created_at` 定位，有 `created_at_iso` 时直接引用其本地时刻，区分用户表述与助手答复。会话按最近更新排列，仅凭标题无法确定发生日期。
3. 用 `mb_admin_memory_work_source_messages` 逐一传 `source: "service_api"`、`source: "mcp"`，加同一 `end_user_id`、`timezone`、`page`、`pagesize` 查未绑定会话的来源消息。该列表按入库时间排序；为捕获事后补录，`start_date` 取窗口起点，`end_date` 可延至当前时刻。用返回的 `dialog_at` 判断实际对话是否落在目标窗口，展示时取 `dialog_at_iso` 或原字段带偏移的 ISO 值；对话时间为空时用 `created_at` 并标“以入库时间代替”。发生时间与入库时间明显不同时并列呈现。
4. 调 `mb_admin_emotion_timeline`，传同一 `end_user_id`、`timezone`、本地日期字符串 `start_date`、`end_date`（YYYY-MM-DD）、`sort: "asc"`、`page`、`pagesize`。按活跃日取情绪统计与质量，缺日记“无情绪记录”。调用 `mb_admin_memory_display_written` 传该 UUID、原窗口的 ISO 起止值 `start_time`、`end_time`、`timezone` 和分页参数，按 `occurred_at` 标记写入展示的发生时间。用 `mb_admin_memory_analytics_memory_insight` 传该 UUID 读取缓存洞察，`is_cached` 为真才引述；单列缓存更新时间与归纳，勿把它当作某日的发言。
5. 普通分页从 `page: 1`、`pagesize: 50` 开始，按返回分页信息续读。若规模大而只抽查部分会话或页，在时间线开头写明覆盖与遗漏。抄录目标窗口 `resolved_window` 中的 `start_iso`、`end_iso`，按记录中带偏移的本地 ISO 字段（如 `occurred_at_iso`）注明完整年月日，再按发生时间升序排列。禁止手算 epoch 毫秒；需引用窗口毫秒数时直接复制返回的 `start_ms`、`end_ms`。相邻且主题相同的记录可合并为一次互动摘要；原始消息和提炼出的写入项仍分别注明来源，不能重复计为两次互动。
6. 输出「本地日期或时刻 / 互动摘要 / 写入记忆 / 当日情绪及样本 / 来源和时间依据」表。再用一段话串起有证据的转折与未覆盖日期。同日的情绪与事件仅能说明时间相邻，避免推断因果。
