---
name: mb-memory-config-tuning
description: 调整记忆配置的名称、说明、抽取、遗忘、情绪写入、反思或人格锚定设置，预览差异，确认后更新并回读验证。
whenToUse: 用户希望改变当前工作空间已有记忆配置的引擎行为或基本信息时使用。
---

# 记忆配置调优

只操作当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。所有带 `confirm` 的工具均按第 5 步预览和确认。

1. 调用 `mb_admin_memory_config_list`（无参数），按名称和 ID 选择当前工作空间内的目标。名称匹配多个配置时，请用户指定一个。记下 `config_id` 和用户希望改变的行为，报告中仅展示必要的配置字段。
2. 修改名称或说明时，从列表读取当前值，用 `mb_admin_memory_config_update` 传 `config_id` 和有变化的 `config_name`、`config_desc`。若用户要求修改关联场景，说明部署服务会忽略 `scene_id`，即使返回成功也不会改变绑定。提取分区的 `pruning_scene` 同样只为兼容保留。
3. 调整引擎时，先调用 `mb_admin_memory_config_read`，传 `config_id` 和下表中的 `section`。

| section | 字段和更新方式 | 更新工具 |
|---|---|---|
| `extracted` | 部分更新。`enable_llm_dedup_blockwise`、`enable_llm_disambiguation` 控制分块去重和消歧。`statement_granularity` 控制陈述粒度（1–3）。`include_dialogue_context` 决定是否带入对话上下文，`max_context` 限制其长度（至少 101 个字符）。 | `mb_admin_memory_config_update_extracted` |
| `forgetting` | 部分更新。`forgetting_threshold` 是遗忘阈值（0–1），`min_days_since_access` 是距上次访问的最短天数（1–365），`forgetting_interval_hours` 是执行间隔（1–168 小时）。 | `mb_admin_memory_config_update_forgetting` |
| `emotion` | 传配置 ID 和布尔值 `emotion_enabled`，控制是否写入对话中识别的情绪。当前配置只提供这个开关。 | `mb_admin_memory_config_update_emotion` |
| `reflection` | 全量更新六项。`reflection_enabled` 是反思开关，`reflection_period_in_hours` 用字符串表示小时数，`reflexion_range` 取 `partial` 或 `all`，`baseline` 取 `TIME`、`FACT` 或 `TIME-FACT`，`memory_verify`、`quality_assessment` 分别控制记忆核验和质量评估。 | `mb_admin_memory_config_update_reflection` |
| `personality_anchor` | 全量更新六项，配置 ID 必须是 UUID。`personality_anchor_enabled`、`personality_anchor_auto_solidify`、`personality_anchor_read_metadata`、`personality_anchor_read_preferences` 分别控制启用、自动固化、读取画像和读取偏好，均传 JSON 布尔值。`personality_anchor_sync_cycle` 取 `daily`、`weekly` 或 `manual`。`personality_anchor_base_principles` 去除首尾空白后最多 4000 个字符，空串会清空。保存设置不会立即触发生成、同步或固化。 | `mb_admin_memory_config_update_personality_anchor` |

4. 用「字段 / 当前值 / 建议值 / 原因」列出差异。当前值已满足目标时直接报告。部分更新只提交 `config_id` 和有变动的字段。全量更新从本次回读中复制其余必填值，保留数据类型，排除 `is_default` 等只读字段。若要沿用的值缺失、包含脱敏标记 `[REDACTED]`，或提交后会因裁剪而改变，先说明哪个字段不能原样保留，请用户确认该字段的目标值。不得回填掩码、猜测原文或索要密钥。
5. 先用完整的拟提交参数调用更新工具，省略 `confirm`。展示实际调用的预览工具名、返回的 `dry_run: true`、目标配置、改动项、影响和全量更新中沿用的字段。等用户明确回复“确认”后，用同一组参数追加 `confirm: true` 提交。若用户修改方案，重新预览。
6. 用同一 ID 和分区回读，核对预期变化与保留值。基础信息通过列表复查。写入超时也先回读，记录哪些字段已验证、哪些仍待确认，再决定是否重试。
