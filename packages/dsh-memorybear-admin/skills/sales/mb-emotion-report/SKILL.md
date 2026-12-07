---
name: mb-emotion-report
description: 只读分析一名用户或按记忆量抽取的用户样本，汇总情绪健康指标、时间趋势、突变和样本质量。
whenToUse: 用户要求查看情绪健康分析、按日期观察情绪波动，或抽样找出需要复核的趋势时使用。
---

# 情绪健康分析

管理员可查看当前 API Key 绑定的工作空间内任一用户的完整记忆，包括姓名、昵称、具体事实、家庭和地点、健康情况、原话及原文片段。单人和抽样报告均可引用这些证据，表格可为易读性使用简称。不得索取、展示或复述完整 API Key、令牌或其他凭据。本技能只读，禁止调用任何写入工具或带 `confirm` 参数的工具，包括预览。

1. 单用户按 `end_user_id`（UUID）查询；若只有业务 ID，用 `mb_admin_end_user_mapping` 的 `other_id` 找到对应 UUID。抽样时，分页读 `mb_admin_dashboard_end_users`（`page`、`pagesize`），按 `items[].memory_num.total` 降序取前 N 名，默认 N=3。此旧列表未列入部署清单；若不可用，用 `mb_admin_dashboard_total_memory_count`（空参数）的 `details` 按 `count` 排序。已有候选 UUID 时，也可用 `mb_admin_dashboard_end_user_memory_counts` 传 `end_user_ids`（每批 1–200 个）核对后排名。注明候选总数与覆盖范围，仅在遍历完整时称为空间前 N 名。
2. 先从宿主 time-context 取得展示时区（默认 `Asia/Shanghai`）的本地日期。headless 缺少上下文时，用可用的本机时钟并注明来源，或说明时区并请用户给出当地日期。默认分析今天及此前六天，写出完整起止日期。时间线和标签都直接传本地 ISO 日期，禁止手算 epoch 毫秒；报告引用工具返回的日期。逐用户调用 `mb_admin_emotion_health`，传 `end_user_id`、`time_range`（`7d`、`30d` 或 `90d`），记录维度、分布、`health_score` 和实际覆盖期。数据稀疏时服务可扩展到 90 天，空分数记为“无数据”。用户指定其他日期段时，时间线和标签用该段，健康分单列所选支持的周期及实际覆盖期。
3. 用 `mb_admin_emotion_timeline` 传 `end_user_id`、`timezone`、`start_date`、`end_date`（本地 `YYYY-MM-DD` 闭区间）、`sort: asc`、`page: 1`、`pagesize: 100`，按页取完目标日期段。它只返回有情绪记录的日期。另用 `mb_admin_emotion_overview` 传 `end_user_id`、同一 `timezone`。两个工具都把时区放入 `X-Timezone`。概览只覆盖最近两个活跃日，单列其日期、`data_quality` 与结论，避免把窗口外的概览并入趋势。
4. 用 `mb_admin_emotion_tags` 传 `end_user_id`、相同 `start_date`、`end_date` 和 `limit: 10`，摘取主要情绪类别、占比和平均强度。分母用覆盖所有类别的 `total_count`。用 `mb_admin_emotion_wordcloud` 传 `end_user_id` 和 `limit: 20`。列出高频词和频数。抽样报告可按主题合并频数，并保留有助于解释趋势的用户、关键词和原始计数。词云不接受日期参数，单列为背景。标签、词云和健康度的 POST 都是只读统计。
5. 按日期和日内样本量比较趋势。若相邻多个自然日均有足够记录且负向类别占比持续偏高，列出日期、类别、各日占比和样本数。若某日相对前几个有记录日出现明显峰值，给出该日及比较日的原始数值、分母与差值。只有数据支持时才标注异常；缺日、单条记录、质量偏低或无法识别情绪方向时标“样本不足”或“方向未定”。统计描述限于已记录的情绪，抽样结果限于入选用户。

单用户输出「姓名或昵称 / 日期与活跃日数 / 情绪记录数 / 健康分及实际周期 / 主要情绪 / 趋势或突变依据 / 样本限制」表。抽样报告按日期汇总样本人数、记录总数及主要情绪类别的占比，并可列出能解释趋势的具名个例、个人健康分或关键词。最后用一行概括最值得复核的日期和对应证据。词云或概览与表中日期不一致时分别注明范围。
