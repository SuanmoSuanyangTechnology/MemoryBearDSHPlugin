---
name: mb-user-profile
description: 只读汇总一名终端用户的记忆概况、兴趣、编码偏好、高价值记忆、情绪和近期会话数。
whenToUse: 用户要求查看指定终端用户的记忆画像，或想了解该用户有哪些兴趣、偏好和近期活动时使用。
---

# 终端用户记忆画像

管理员可查看当前 API Key 绑定的工作空间内任一用户的完整记忆，包括姓名、昵称、具体事实、家庭和地点、健康情况、原话及原文片段。画像可引用涉及其他用户的相关细节，表格可为易读性使用简称。不得索取、展示或复述完整 API Key、令牌或其他凭据。本技能只读，禁止调用任何写入工具或带 `confirm` 参数的工具，包括预览。

1. 定位一名用户。已知内部 UUID 时用 `mb_admin_end_user_info` 的 `end_user_id` 核实资料，已合并的 ID 会解析到目标。已知业务 ID 或名称时用 `mb_admin_end_user_mapping` 的 `other_id` 精确匹配或 `other_name` 模糊匹配，用 `page`、`page_size` 分页。也可用 `mb_admin_dashboard_end_users` 传 `keyword`、`page`、`pagesize` 列候选，此旧列表若不可用则用映射。重名时列出姓名和业务 ID 区分候选，等用户选定再取画像。后续用同一目标的 `end_user_id` 和相应映射中的 `other_id`。
2. 用 `end_user_id` 分别调用 `mb_admin_memory_analytics_user_summary`、`mb_admin_memory_analytics_memory_insight` 读摘要及洞察，按各自的 `is_cached` 标注可用性，缺失写“尚无缓存”。再用同一 UUID 调用 `mb_admin_memory_analytics_end_user_info` 读取领域资料。这个分析别名与第 1 步的资料只计一次。区分资料中的事实和缓存给出的解读。
3. 调用 `mb_admin_memory_analytics_interest_distribution`，传 `end_user_id`、`limit: 5`（允许 1–5），列个人兴趣的名称和出现频次。另用 `mb_admin_memory_analytics_hot_memory_tags` 传 `limit: 5`，列出标签名称及各自覆盖的不同用户数，作为空间背景。
4. 先用 `mb_admin_end_user_mapping` 核对目标的精确映射，可复用第 1 步的匹配结果。映射为空时报告“用户不存在或无映射”，跳过本步。用 `mb_admin_preference_recall_full` 传 `other_id` 读取活跃编码偏好的 `count`，概括主要类别。用只读的 `mb_admin_preference_recall` 传同一 `other_id` 和非空 `current_user_message`。优先用用户给出的具体任务；缺省时用示例任务“为这个项目编写一个单元测试”，在报告中标明示例及其命中数，与全量计数分列。两项均通过 `X-End-User-Other-Id` 传外部 ID。
5. 用 `mb_admin_value_ranking_permanent_memories` 传 `end_user_id`、`page: 1`、`pagesize: 100`。按 `items[].properties.value_score` 与用户指定的阈值计数，未指定时以 100 分为高价值口径，另列永久配额使用量 `quota.used`。排行按价值降序，逐页数达标的存活语句，遇到低于阈值或末页即停；查满 5 页仍有达标项且有下一页时，报告“至少 X 条（已查 5 页）”。分页总数涵盖所有上榜语句。
6. 用 `mb_admin_emotion_overview` 传 `end_user_id`、`timezone`（默认 `Asia/Shanghai`，工具写入 `X-Timezone`），概括最近两个有记录的本地日及数据质量。
7. 先从宿主 time-context 取得展示时区的本地日期和时刻，headless 缺失时注明所用本机时钟，或说明时区并向用户核实。近期会话按窗口内至少有一条当前消息计数，默认取今天及此前六个本地日，截至查询时刻。用 `mb_admin_memory_work_conversations` 传 `end_user_id`、`page: 1`、`pagesize: 20`，读取最近更新的活跃会话。列表没有日期过滤，仅给出的 ID 和标题无法用于按日计数。对每个不同的 `items[].id`，用 `mb_admin_memory_work_messages` 传同一 `end_user_id`、该 `conversation_id`、同一 `timezone`、起日 `start_date`（YYYY-MM-DD）、截止时刻 `end_date`（带偏移的 ISO 8601）及 `page: 1`、`pagesize: 1`，只判断有无命中。报告抄录 `resolved_window` 中的本地 ISO 起止时刻，需列毫秒时也复制返回值，禁止手算 epoch 毫秒。最多查 20 个会话。查全才报精确数，否则报“至少 X 个”，同时列已核查数和列表的活跃会话总数 `total`。

用「概况 / 兴趣 / 偏好 / 高价值记忆数量 / 情绪 / 近期会话数」六栏报告标明对象姓名或昵称、统计窗口、计数口径及缺失项。可直接摘取支撑画像判断的具体记忆，并注明来源。
