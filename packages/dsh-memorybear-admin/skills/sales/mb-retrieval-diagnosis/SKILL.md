---
name: mb-retrieval-diagnosis
description: 对比一个问题在目标知识库各检索类型下的命中，定位文档、解析、分块或检索参数问题，修复后用原问题复测。
whenToUse: 用户反馈搜不到、排名靠后、命中错误文档或返回片段无法回答问题时使用。
---

# 检索效果诊断

只操作当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。管理员执行带 `confirm` 的工具时，先省略该参数调用，列出实际预览的工具名、返回的 `dry_run: true`、变更对象和影响，等用户明确回复“确认”后，再以原参数加 `confirm: true` 执行。

## 角色降级说明

销售完成只读诊断、参数对照和复测，需要修改资料时，将相关文档、分块和复现条件交给交付或管理员。交付可预览新增或修改分块及重解析，将改动参数与影响交管理员。删除分块由管理员预览，所有远端变更由管理员正式执行。

## 操作步骤

1. **复现问题。** 记录用户的原问题、目标库和预期答案或来源。用 `mb_admin_kb_get` 传 `knowledge_id` 核对目标。只给了库名时先用 `mb_admin_kb_list` 的 `keywords` 定位。库在子目录时传该文件夹 ID 作为 `parent_id`。重名时先明确 ID。保留用户原有检索参数作为基线。
2. **逐种测试。** 调用无参数的 `mb_admin_chunk_retrieve_types`，用 `mb_admin_chunk_retrieval_test` 比较适用的类型。固定 `query` 原文、仅含目标库 ID 的 `kb_ids`、`top_k` 和过滤条件，只变更 `retrieve_type`。未给基线参数时可统一用 `top_k` 为 5，并注明。目标是普通原文分块时比较普通类型。目标是审核通过且启用的 FAQ 时另测 `wiki-faq`，使用文本问题，清空文件名过滤及生效的元数据条件。记录首个相关块或 FAQ 的排名及其 ID，单列调用错误。以片段能否回答问题判断相关性。
3. **检查证据。** 检索结果是数组。普通块的来源是 `metadata.document_id`，已索引块的 ID 是 `metadata.doc_id`。图谱上下文块按 `metadata.chunk_type` 单列，FAQ 单列 `metadata.faq_id`。用 `mb_admin_doc_list` 传 `kb_id`，按需传 `keywords`、`page`、`pagesize` 找预期文档。用 `mb_admin_doc_get` 传 `document_id` 核对库、文件名和解析配置，用 `mb_admin_doc_status` 查 `parse_state`、`progress_msg`、`chunk_num`。对照 `mb_admin_chunk_list` 的正式分块和 `mb_admin_chunk_preview` 的前五页预览，两者都传 `kb_id`、`document_id`。只在正式列表用 `keywords` 过滤，预览忽略该参数。选择实际命中的正式分块，用 `mb_admin_chunk_get` 传上述两个 ID 和 `doc_id` 核读原句、前提和上下文。
4. **按证据选修复。** 给出最能解释现象的一项，并注明支撑它的文档或分块 ID。

   | 观测 | 优先处理 |
   |---|---|
   | 实际查询库与预期文档所属库不同 | 改正 `kb_ids`，原样复测 |
   | 在正确的库内查完相关文档仍缺少来源 | 补录原文。查询范围不完整时注明范围 |
   | `failed` 或 `no_progress` | 失败看进度消息，按错误修复。尚未提交的文档安排解析，已提交且无进度时先复查文档状态 |
   | 一个块含多个无关主题，或相邻块把条件和结论拆开 | 分别建议按小标题拆分，或保留相邻上下文。对照解析预览验证边界 |
   | 正确片段已入索引，放宽阈值或扩大候选数后才出现 | 每次只动一项。分词通道阈值 `similarity_threshold` 适用于 hybrid。语义通道阈值为 `vector_similarity_weight`。恢复基线后再单独增大 `top_k`，观察无关命中 |

5. **落实所选修复。** 只要求诊断时，在建议处结束。需要修改时按所选方案预览并确认。`mb_admin_chunk_add` 传 `kb_id`、`document_id` 和新 `content`，新增子块还要传 `chunk_type` 为 `child` 和父分块的 `parent_id`。`mb_admin_chunk_update` 传 `kb_id`、`document_id`、正式块 `doc_id` 和新 `content`。`mb_admin_chunk_delete` 传前三个 ID。`mb_admin_doc_parse` 传 `document_id`，会替换文档已有索引分块。写入结果不明时先查现状。
6. **复测。** 重解析后用 `mb_admin_doc_status` 查结果。达到 `completed` 再复测，`failed` 时报告错误，仍在解析时标为待复测。用原问题、同一目标库和修复前各类型的参数再测。若修复的是检索参数，只改选定的那一项。按“类型 / 修复前后相关块排名 / 来源文档 / 能否回答”报告，仍未命中时记录下一条待核实的原因。
