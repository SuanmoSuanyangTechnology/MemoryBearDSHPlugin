---
name: mb-memory-graph-explore
description: 只读探索终端用户的记忆节点、实体关系和场景社区，也可跨用户抽样汇总图谱结构。
whenToUse: 用户想理解一张记忆图谱中的核心实体及联系、寻找可演示的社区，或了解空间内常见图结构时使用。
---

# 记忆图谱探索

只读查询当前 API Key 绑定的工作空间。管理员可查看空间内任一用户的完整记忆，包括姓名、昵称、具体事实、家庭和地点、健康情况、原话及原文片段。单人探索和跨用户抽样都可展示具体实体和关系，表格可为易读性使用简称。不得索取、展示或复述完整 API Key、令牌或其他凭据。

1. 用 `mb_admin_end_user_mapping` 核对目标用户（精确 `other_id` 或 `end_user_id`）。以下四项图谱工具均必须逐次传该用户的内部 UUID `end_user_id`。若用户要看整个空间，按 `page`、`page_size` 分页读映射，按用户指定的群体抽样；未指定时取至多五名，记下选取方式、已扫描与入选人数。逐用户运行，再汇总结构，不能省略 ID 查询“全空间图”。
2. 调用 `mb_admin_memory_analytics_graph_data` 获取节点、聚合边及 `statistics.per_type`；只需看实体和陈述时传 `node_types: "ExtractedEntity,Statement"`。按每类的 `returned`、`total`、`truncated` 标明图的覆盖。选一个涉及业务问题、有关系边的真实实体，用其不透明节点 ID 当 `center_node_id`，配 `depth: 1`、`limit: 30` 看邻域。中心模式忽略类型筛选，普通模式按类型配额截取。虚拟偏好分组不可作中心。
3. 用同一 UUID 调用 `mb_admin_memory_analytics_community_graph`，从社区与实体节点及 `edges` 找真实成员关系，优先用已有的社区名、摘要。再查 `mb_admin_memory_analytics_scene_community_graph`，取 `groups` 中真实社区、已有场景摘要数与 `UNASSIGNED` 未归组数。实体社区和场景社区分别计数。调用 `mb_admin_memory_analytics_node_statistics`，按返回的 `type` 对齐八类记忆数量及占比。
4. 单人输出「主题或实体 / 关联对象 / 关系及方向 / 社区 / 演示事实」。依据图中 `a_to_b`、`b_to_a` 的关系类型和谓词说明方向，把有向关系与页面分组区分。在“演示事实”列填写图中可核实的具体事实或陈述原文，缺少关系时在表中注明。抽样汇总列出分类总量、出现某种结构的用户数和分母，并可用具名用户的关系举例。分类比例用样本计数重新计算。同名实体在不同人图中分别计数，不连跨用户边。空图、截断、单接口失败和未纳入样本分别标注。
