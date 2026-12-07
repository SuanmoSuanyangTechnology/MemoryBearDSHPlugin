---
name: mb-workspace-inspection
description: 只读巡检当前记忆熊空间，盘点知识库和文档，核查记忆总量、分类快照与热门标签，并抽查用户活动。
whenToUse: 用户要求空间巡检、盘点资源或检查知识库和记忆运行情况时使用。
---

# 空间巡检

只巡检当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。本技能只读，禁止调用任何写入或带 `confirm` 的工具，包括预览。巡检报告保留定位所需的资源 ID，有助于说明异常时可引用用户姓名、原始消息或记忆正文，遮蔽其中的凭据。

1. 用空参数调用 `mb_admin_check_access`，分别记录 `rag`、`memory` 的状态。在状态为 `ok` 且工具可用的范围内继续，将其余范围及失败原因写入报告。
2. 有 RAG 权限时，用 `mb_admin_kb_list` 从根目录的 `page: 1`、`pagesize: 50` 开始，按 `page.has_next` 翻页。遇到 `type=Folder`，以其 ID 作 `parent_id` 分页列出子项。按 ID 去重，文件夹单列。记录各库名称、ID、`doc_num` 和 `chunk_num`。缺少文档数时取该库文档列表的 `page.total`，缺少分块数时注明“未返回”。
3. 每个库用 `mb_admin_doc_list` 传 `kb_id`、`page: 1`、`pagesize: 50`，最多检查前三页，到末页即停。记录总文档数与实际检查数。用 `mb_admin_doc_status` 传 `document_id` 核实进度异常的文档，按 `parse_state` 区分失败、取消、处理中、完成、尚无进度和未知状态。对失败文档记录名称、所属库、文档 ID 和 `progress_msg` 摘要。报告中的异常数限定在已查样本内。
4. 有记忆权限时，用空参数调用 `mb_admin_dashboard_dashboard_data`，按 `storage_type` 读取 `neo4j_data` 或 `rag_data` 的空间指标。记录顶层的今日净更新条数 `memory_update` 和较昨日净更新的条数差 `memory_update_change`。用空参数调用 `mb_admin_dashboard_total_memory_count`，记录用户计数器聚合的 `total_memory_count`、`host_count`。RAG 存储分支按文档分块计数，两种统计值应分别列出。指标为 `null` 时注明“数据不可用”。
5. 用空参数调用 `mb_admin_memory_analytics_workspace_statistics`，按 `statistics[].type` 记录八类记忆的 `count`、`percentage`、`change`，并列出 `total_count`、`total_users` 和快照时间 `generated_at`。分类可重叠，`change` 的基准为上一份快照，`0.5` 表示增加 50%。统计读取可能由服务端自动刷新快照。用 `mb_admin_memory_analytics_hot_memory_tags`（`limit: 10`）读取标签，按返回数组中的 `name` 和 `frequency` 列出采用该标签的不同用户数。
6. 用空参数调用 `mb_admin_memory_config_list`，按返回数组统计配置数并列出已激活配置。部署版已下线场景简表接口，不调用 `mb_admin_memory_config_scenes_simple` 或 `mb_admin_ontology_scene_list_simple`。如需盘点或维护场景，到管理后台核对。
7. 需要用户活动样本时，从第 4 步的 `details` 中按 `count` 选取最多 3 个 `end_user_id`。若用户指定了业务 ID 或名称，用 `mb_admin_end_user_mapping` 的 `other_id` 或 `other_name` 查询，按 `page`、`page_size` 分页。从匹配项提取 `end_user_id`，用 `mb_admin_dashboard_end_user_memory_counts` 的 `end_user_ids` 分批读取计数，每批 1–200 个 UUID。无匹配时结束抽样；整批查询失败时记录原因。
8. 对每个样本调用 `mb_admin_memory_display_all`，传 `end_user_id`、`timezone`（用户展示时区，如 `Asia/Shanghai`）、`include_engines: false`、`page: 1`、`pagesize: 20`。若用户指定相对窗口，先从宿主 time-context 获取该时区的当前日期，缺失时注明所用本机时钟，或说明时区并向用户核实。限定窗口时加 `start_time`、`end_time`，完整日传 ISO 日期，精确时刻传带偏移的 ISO 日期时间。报告直接抄录 `resolved_window` 返回的本地 ISO 起止值或对应毫秒数，禁止手算 epoch 毫秒。按 `items[].source` 分别统计本页写入和检索条数，并注明时区、时间窗与展示记录的抽样上限。

用中文输出「项目 / 数量或状态 / 覆盖范围」概览表，注明各指标口径、快照时间和样本量。列出可定位的异常及实际的权限或数据缺口。若有待核实的问题，给出一项有证据支持的后续检查。
