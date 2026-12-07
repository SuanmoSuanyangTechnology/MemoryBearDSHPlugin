---
name: mb-ops-weekly
description: 只读汇总空间的记忆增量、写入与检索展示量、重点用户和知识库文档数，生成注明统计口径的运营周报。
whenToUse: 用户需要最近一周或指定日期范围的空间运营数字、趋势和资源盘点时使用。
---

# 空间运营周报

只查当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。全程只读，禁止调用任何写入或带 `confirm` 的工具，包括预览。

1. **定报告窗口。** 先按用户时区（默认 `Asia/Shanghai`）从宿主 time-context 取得今天的本地日期。headless 缺少上下文时，用可用的本机时钟并注明来源，或说明时区并请用户给出当地日期。默认取截至昨天的 7 个完整自然日。所有区间查询传同一组 `start_time`、`end_time`（两个本地 `YYYY-MM-DD`，首尾日均包含）和 `timezone`。精确到时刻时传带偏移的 ISO 8601。报告抄录 `resolved_window` 的时区和 `start_iso`、`end_iso`；如需毫秒数，原样抄录 `start_ms`、`end_ms`，禁止手算 epoch 毫秒。
2. **看记忆存量和分类。** 用空参数分别调用 `mb_admin_dashboard_dashboard_data`、`mb_admin_dashboard_total_memory_count` 和 `mb_admin_memory_analytics_workspace_statistics`。按 `storage_type` 选 `neo4j_data` 或 `rag_data`，另列用户计数器的 `total_memory_count`、`host_count`。分类快照记录 `generated_at`、`total_count`、各 `statistics[].type` 的计数与变化。读取可触发服务端自动刷新。仪表盘 `memory_update_change` 是条数差，分类快照的 `change`、`total_count_change` 以上一快照为基准。这些指标均按查询时点展示，不能直接得出周增长率。
3. **看增量趋势。** 调用 `mb_admin_dashboard_memory_increment_daily`，传上述三个窗口参数。按 `items[].date_utc`、`items[].total_num` 逐个列出 UTC 日期及该日最新记录的增量，归纳峰值和升降。上海窗口的两端可能只覆盖部分 UTC 日。标明分桶时区、实际有记录的天数，缺记录写“无记录”，不补零或折算成上海自然日增量。
4. **算区间展示量。** 分别调用 `mb_admin_memory_display_written`、`mb_admin_memory_display_retrieved`，省略 `end_user_id` 即查全空间，两者均传区间和 `page: 1`、`pagesize: 1`。直接取响应中筛选后的 `page.total`。若部署未给总数，则以 `pagesize: 100` 分页计数至末页。未查完只报已读数及覆盖范围。写入和检索各按展示记录计数，同一条记忆可以多次出现。注明部署文档记录 v0.5.6–v0.5.9 对 community 检索展示的临时过滤。
5. **列重点用户。** 从用户计数器的 `details` 取各 `end_user_id`，以 `end_user_ids` 分批传给 `mb_admin_dashboard_end_user_memory_counts`（每批 1–200 个本空间 UUID，无用户时跳过）。按核实的当前记忆量降序列前 5 名，按返回的名称或标识列示。整批失败时注明覆盖缺口。榜单反映存量，周内活跃度须另用上一步的同窗口按用户查展示量。
6. **盘点知识库和文档。** `mb_admin_kb_list` 从根目录按 `page`、`pagesize` 翻页，遇 `type=Folder` 以文件夹 ID 作 `parent_id` 继续，按 ID 去重，库数排除文件夹。对每个库用 `mb_admin_doc_list` 传 `kb_id`、`page: 1`、`pagesize: 50`，记 `page.total` 并与 `doc_num` 核对。要统计本周新增，翻完所需页，有明确单位的毫秒 `created_at` 可直接与返回的 `start_ms`、`end_ms` 比较；有明确偏移的日期时间可按其绝对时刻判断。按唯一库或文档 ID 统计落入闭区间的个数。注明这是当前可见且在窗口内创建的数量。时间戳缺失或遍历不全时报告覆盖率，无法推算净增长。

用「指标 / 数值 / 时间或覆盖范围 / 趋势与口径」列出周报，写明显著变化发生的日期与幅度。将当前存量、快照变化及窗口内活动分列。权限失败、缺记录和实际为零分别标明。
