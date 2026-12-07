---
name: mb-memory-quality
description: 默认只读体检重复、冲突、陈旧、低价值记忆与情绪标注缺口；重复用户可另行确认归并。
whenToUse: 用户希望为指定用户或抽样用户找出有证据的记忆质量问题，判断应复核哪些记录时使用。
---

# 记忆质量体检

只检查当前 API Key 绑定的一个工作空间。不得展示、复述或索取完整密钥。体检只读，用户归并按最后一步单独授权。

## 角色降级说明

销售和交付只出体检报告。若业务方另行要求归并重复账号，将已核实的来源、目标和归属影响交管理员，由管理员完成第 6 步。

## 操作步骤

1. 有明确对象时用 `mb_admin_end_user_mapping` 传 `other_id` 精确匹配或传 `end_user_id` 核实。抽样时按 `page`、`page_size` 分页读映射，用 `mb_admin_dashboard_end_user_memory_counts` 传 `end_user_ids`（每批 1–200 个 UUID）核对记忆量，从低、中、高用量各选一名；记录实际抽样范围与缺数。按用户区分样本，可使用实际姓名或简称。
2. 逐人以同一 `end_user_id` 调用 `mb_admin_value_ranking_permanent_memories`（`page: 1`、`pagesize: 50`）。按返回的 `page.total` 抽取首尾页，对小样本只取一遍。记录陈述、`created_at`、`value_score` 和 `is_permanent`。再读 `mb_admin_explicit_memory_semantics` 核对实体定义，读 `mb_admin_implicit_memory` 核对习惯是否仍有效、偏好的证据与更新时间。读 `mb_admin_memory_analytics_graph_data`（`node_types: "Statement,ExtractedEntity"`）检查关键陈述的关联及返回量，读 `mb_admin_memory_analytics_node_statistics` 取得分类计数。
3. 同一主体、事实、时间和语境都相同，才记疑似重复；相反说法先分辨是偏好随时间改变、适用情境不同，还是同一时点的冲突。有明确后续替代或有效期已过才报陈旧，创建时间久仅作线索。结合低分、缺少可复用信息及重复语句识别噪声，列出数量与支持判断的记忆片段，遮蔽其中的凭据。图谱有截断时只计已抽查记录。
4. 若需按相对日期抽查，先从宿主 time-context 确认展示时区的当地日期；缺失时注明所用本机时钟，或说明时区并请用户核实。调用 `mb_admin_emotion_tags`，传 `end_user_id`、所查日期段 `start_date`、`end_date`（YYYY-MM-DD）及 `limit: 10`。比较 `total_count` 与同一时段抽到的、有明显情绪表达的陈述和图节点情绪属性。整体统计缺少记录仅列为覆盖待核；日期缺失或未取得原始表达时，不推断具体漏标。明确区分接口失败、快照未生成和成功返回零条。
5. 输出问题表「用户 / 问题类型 / 证据对和日期 / 抽查量及疑似数 / 判断与建议」。可待复核的旧说法保留原时间，不自动删除、重写或合并记忆节点。
6. 仅当用户另行明确要求归并，且业务方能核实是同一个人拥有的重复终端账号时，执行身份归并。重名、相似语句或近似画像不足以定位同一人。先用 `mb_admin_memory_merge` 传已核实的来源 UUID 数组 `end_user_ids` 与保留的目标 UUID `target`，来源排除目标，省略 `confirm` 调用预览。列出实际调用的工具名、返回的 `dry_run: true`、来源、目标、各自记忆量与不可逆的归属变更；用户明确回复“确认”后，原参数仅加 `confirm: true` 执行。对象、方向或数量有变重新预览、重新确认。用 `mb_admin_end_user_info` 逐个以原来源 `end_user_id` 回读，核对是否解析到目标。
