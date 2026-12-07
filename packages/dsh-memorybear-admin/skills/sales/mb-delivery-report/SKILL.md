---
name: mb-delivery-report
description: 将空间配置、资料、实测问答与演示记忆覆盖整理成面向客户的只读交付验收报告。
whenToUse: 商务同事要向客户说明已交付哪些能力、哪些已经验收以及剩余问题时使用。
---

# 交付验收报告

只读核对当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。默认在对话中输出 Markdown。面向客户用业务名称和文档标题，尽量省略内部 UUID。可用项目范围内已核实的具名用户和具体记忆说明验收结果，引用时遮蔽凭据。

按以下七节形成报告，首页写项目、验收日期、约定范围和结论。从宿主 time-context 获取项目时区（默认 `Asia/Shanghai`）的当地日期，缺失时注明所用本机时钟，或说明时区并请用户核实。每项指标附采集时间和覆盖范围。若按验收期查召回展示，传 ISO 起止值 `start_time`、`end_time` 与 `timezone`，精确时刻带偏移；抄录 `resolved_window` 返回的本地 ISO 时刻或对应毫秒数，禁止手算 epoch 毫秒。缺少证据时给出待验项。

## 角色降级说明

销售在对话中交付完整报告。用户需要 Markdown 文件时请交付或管理员导出；需要重新发起记忆问答时，保留“确认后补测”并交管理员执行。

## 操作步骤

1. **配置概览。** 用 `mb_admin_check_access` 核对权限，按实际开放范围说明可用能力。用 `mb_admin_memory_config_list` 定位项目配置，并用 `mb_admin_memory_config_read` 分别传 `config_id` 与所需 `section`（如 `emotion`、`forgetting`），按业务行为写明已核实的设置。
2. **知识库清单。** 用 `mb_admin_kb_list` 分页并在子目录传 `parent_id`，只统计范围内的库。逐库用 `mb_admin_doc_list` 传 `kb_id`、`page`、`pagesize`，必要时用 `mb_admin_doc_status` 传 `document_id` 核对解析。按「库名 / 资料用途 / 文档数 / 已解析数 / 异常」列出。
3. **评测结果。** 用 `skill` 加载 `mb-faq-eval`，使用本次目标库和题单的实测结果；没有当前记录就执行其只读评测。展示题数、完整命中 / 部分命中 / 未命中、未执行与待补依据、严格命中率、门槛，并举一条短证据。抽样覆盖范围写在结论旁。
4. **记忆统计。** 用 `mb_admin_dashboard_dashboard_data` 和 `mb_admin_dashboard_total_memory_count` 读取存储类型、空间计数与用户数，标清统计口径。项目仅覆盖部分用户时用 `mb_admin_dashboard_end_user_memory_counts` 的 `end_user_ids` 分批核实，每批 1–200 个空间内 UUID。输出汇总值。
5. **演示数据覆盖。** 用 `skill` 加载 `mb-demo-reset`，按其第 1–2 步盘点，分列空间已核实总数、项目场景样本数和待核实项。对已核实样本，用 `mb_admin_explicit_memory_semantics` 或 `mb_admin_implicit_memory` 传内部 `end_user_id` 核对可见的事实或偏好。用 `mb_admin_memory_display_retrieved` 传同一 `end_user_id` 查已有召回记录，核对题目和命中内容。分别标明可见记忆、与验收题匹配的历史召回证据；若验收要求重新提问，记“确认后补测”，报告期间仅做只读查询。
6. **已知问题。** 按「问题 / 观测证据 / 对验收的影响 / 状态」列项。区分未通过、异步处理中和没有足够证据。
7. **下一步。** 每个待办对应一项验收缺口，写出负责人或待指定角色、复测方法和客户已约定的日期。缺少验收标准时说明待双方补齐的条目。

有导出工具的交付或管理员角色需要文件时可用 `mb_admin_export_markdown`。用户要求导出时，用 `filename`、`content` 省略 `confirm` 获取本地预览，列出实际调用的工具名、返回的 `dry_run: true`、目标路径、大小及新建或覆盖影响；等用户明确回复“确认”后，以原参数加 `confirm: true` 执行。更换文件名或修改内容需重新预览和确认。
