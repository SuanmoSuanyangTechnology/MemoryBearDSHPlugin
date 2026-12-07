---
name: mb-industry-config
description: 为七个行业用例推荐记忆引擎参数，按当前配置逐项预览差异，确认后分区更新并回读。
whenToUse: 商务交付需要为某行业 POC 选择或调整记忆配置，并向客户解释取值理由时使用。
---

# 行业记忆配置模板

只操作当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。用 `mb_admin_memory_config_list` 核对已有配置，优先选专用于该项目的配置，重名时先消歧。告知配置变更会影响使用它的用户。先以 `config_id` 及 `section` 分别调用 `mb_admin_memory_config_read`，读取下列五个分区，保留本轮基线。

以下是 POC 起点，可按客户验收目标修改。每列按下方定义映射字段；数字作为数值，布尔值在实参中传 JSON 布尔值。

| 行业 / 要验证的行为 | extracted 粒度 / 上下文 | forgetting 阈值 / 最短天数 | emotion 写入 | reflection 周期 / 基线 | personality_anchor 启用 / 读偏好 / 同步 |
|---|---|---|---|---|---|
| 医疗：跨次复诊时能串起用药与不适记录 | 2 / true | 0.20 / 90 | true | "24" / TIME-FACT | false / false / manual |
| 电商：售后跟进保留诉求与沟通习惯 | 2 / true | 0.35 / 30 | true | "12" / FACT | true / true / weekly |
| 教育：比较不同课次的薄弱点与进展 | 2 / true | 0.25 / 60 | true | "24" / TIME-FACT | true / true / weekly |
| 金融：核对客户陈述的风险意愿及变化时间 | 2 / true | 0.20 / 90 | false | "24" / TIME-FACT | false / false / manual |
| 养老：隔周探访仍能延续熟悉的相处方式 | 2 / true | 0.20 / 90 | true | "24" / TIME | true / true / weekly |
| 出行：复用住宿习惯并区分不同行程 | 2 / true | 0.30 / 45 | false | "24" / FACT | true / true / weekly |
| 陪伴：连续观察情绪和本人表达的偏好 | 2 / true | 0.25 / 45 | true | "12" / TIME | true / true / daily |

| 分区 / 工具 | 构造参数 |
|---|---|
| extracted · `mb_admin_memory_config_update_extracted` | 表中两列值依次为 `statement_granularity`（整数 1–3）、`include_dialogue_context`。部分更新，只传变化字段及 `config_id`。 |
| forgetting · `mb_admin_memory_config_update_forgetting` | 对应 `forgetting_threshold`（0–1）、`min_days_since_access`（整数 1–365）。部分更新，只传变化字段及 `config_id`。该天数用于遗忘策略判断，不代表数据删除期限。 |
| emotion · `mb_admin_memory_config_update_emotion` | 传 `config_id` 和 `emotion_enabled`。 |
| reflection · `mb_admin_memory_config_update_reflection` | 全量传 `config_id` 及六个字段。表中两项为 `reflection_period_in_hours`（字符串）和 `baseline`（TIME、FACT、TIME-FACT）。七种模板其余四项建议 `reflection_enabled: true`、`reflexion_range: "partial"`、`memory_verify: true`、`quality_assessment: true`。 |
| personality_anchor · `mb_admin_memory_config_update_personality_anchor` | 全量传 UUID 格式的 `config_id` 及六个字段。表中三项依次为 `personality_anchor_enabled`、`personality_anchor_read_preferences`、`personality_anchor_sync_cycle`（daily、weekly、manual）。其余建议 `personality_anchor_auto_solidify: false`、`personality_anchor_read_metadata: false`，`personality_anchor_base_principles` 沿用回读文本（首尾裁剪后最多 4000 字符，空串会清空）。 |

## 角色降级说明

交付角色在第 2 步列出实际预览、差异及影响后，把方案交给管理员。管理员在自己的 profile 中用相同参数重新预览，确认后提交更新，再回读核对。若更新工具不可用，只列基于回读的建议，注明“未预览”。

## 操作步骤

1. 按「配置名称 / 分区 / 字段 / 当前值 / 建议值 / 业务原因」列差异。对全量更新列出所有必填值，标明沿用项。用户调整部分目标时，其余必填值从本轮回读原样带入。读不到原值、被掩码或裁剪会改变原文时先解决该字段，不能用空值占位；跳过无差异的分区。
2. 对每个拟变更分区以实际参数调用对应工具，省略 `confirm`。逐项列出实际调用的更新工具名、返回的 `dry_run: true`、差异和影响。管理员等用户对这一批明确回复“确认”后，才逐项以原参数加 `confirm: true` 执行。目标、字段、取值或批次变化均须重新预览和确认。部分失败就记录已完成分区，提交结果不明时先回读。
3. 用最初的 `config_id`、`section` 逐项回读核对，报告已验证、失败和待确认字段。人格锚定设置保存后不会立即生成或固化内容；业务效果需通过客户验收样例验证。
