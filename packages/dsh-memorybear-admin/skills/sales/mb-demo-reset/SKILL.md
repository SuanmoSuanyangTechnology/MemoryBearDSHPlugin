---
name: mb-demo-reset
description: 只读盘点演示账号、记忆量和最近活动，生成可供管理员核对的后台清理清单。
whenToUse: 用户要查看演示数据规模、定位某批演示账号或准备在管理后台清理时使用。
---

# 演示数据清理/盘点

只读，只查当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。服务 API 没有删除终端用户或清理演示记忆的端点。

1. 用 `mb_admin_end_user_mapping` 从 `page: 1`、`page_size: 100` 起列出工作空间全部映射，不传身份筛选条件，翻页直到 `page.hasnext` 为 false。在每页 `items` 中筛选 `other_id` 或 `other_name` 以小写字面前缀 `demo-` 开头的账号，按内部 `end_user_id` 去重。`other_id` 查询只支持精确匹配，不能传 `other_id: "demo-"` 做前缀搜索。
2. 对上述候选用 `mb_admin_end_user_info` 核对返回的 `end_user_id`。返回同一 UUID 的计入工作空间演示账号数；重定向或无法核对的候选单列“待核实”，不计入已核实总数。记录扫描页数、已核实数和待核实数，未扫完注明覆盖缺口。指定场景或批次时另列范围内账号数。后续记忆量和活动只查已核实的演示账号。
3. `mb_admin_dashboard_end_user_memory_counts` 用 `end_user_ids` 分批（1–200 个 UUID）取记忆量。对这些用户逐个用 `mb_admin_memory_work_conversations` 传 `end_user_id`、`page: 1`、`pagesize: 1`，取最近会话更新时间；缺少会话则用 `mb_admin_memory_display_written` 传相同参数和 `timezone`（默认 `Asia/Shanghai`）取最近写入展示时间。若限定最近若干天，先从宿主 time-context 获取当地日期，缺失时注明所用本机时钟，或说明时区并请用户核实。对写入展示传 ISO 起止值 `start_time`、`end_time`，精确时刻带偏移。抄录工具返回的本地 ISO 时刻，禁止手算 epoch 毫秒。标明活动来源和时区；无记录写“未观察到”，查询失败写“未知”。需要说明某次活动时，可引用实际返回的记录。
4. 输出「演示批次或演示别名 / 记忆量 / 最近可见活动 / 核对状态」，给出去重账号数、已核实总记忆量和缺失项。管理后台操作占位：请管理员进入「[本部署的管理后台入口] → [终端用户或数据管理]」，按本清单核对空间、账号和影响，再按后台提供的流程处理；若部署未提供清理入口，交给该部署的管理员。盘点结果不得标作已清理。只有来源和目标都已核实为重复演示身份时可建议归并，归并保留数据，必须由用户另行明确提出，本技能只给建议。
