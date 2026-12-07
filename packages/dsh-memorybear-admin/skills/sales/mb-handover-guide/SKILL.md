---
name: mb-handover-guide
description: 只读盘点空间，为客户管理员生成文档维护、记忆调优、服务 API 接入和故障处理交接说明。
whenToUse: 项目交接给客户管理员，需要一份基于当前空间资源、带安全示例的日常运维指南时使用。
---

# 交付交接文档

只读盘点当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。默认在对话中输出 Markdown。为接手维护的管理员写操作指引，生成指南期间不执行示例或变更。

## 角色降级说明

销售在对话中交付完整指南。文中引用的上线、导入和配置调优技能供接手的管理员使用。用户需要 Markdown 文件且导出工具不可用时，请交付或管理员导出。

## 操作步骤

1. **资源清单。** 用 `mb_admin_check_access` 查 `rag`、`memory` 状态。用 `mb_admin_kb_list` 分页列库，进入文件夹时传 `parent_id`，用 `mb_admin_doc_list` 传 `kb_id`、`page`、`pagesize` 列资料；用 `mb_admin_memory_config_list` 列项目配置。交付「名称 / 用途 / 资料或绑定范围 / 维护角色」，只收录本次项目资源，负责人未知留空待补。
2. **如何新增资料。** 告知管理员打开目标知识库、核对目录、选择本地文件或问答表、预览后确认导入。普通资料上传后跟踪文档解析至完成，核对分块数，再用一道有标准答案的问题检索验收。问答表首行是表头，前两列为问题和答案。单份资料可另行使用 `mb-kb-launch`，整批材料使用 `mb-kb-bulk-import`，保留成功、重复和失败的明细。
3. **如何调整记忆配置。** 按配置名称和用户绑定核对影响范围。管理员可先用 `mb_admin_memory_config_read` 传 `config_id` 及 `section` 回读目标分区，再在单独会话使用 `mb-memory-config-tuning`，按差异预览和确认流程提交并回读。交接时列出本项目最常调整的设置及复测方法，例如开启情绪写入后在后续对话中观察情绪记录。
4. **/v1 接入示例。** 以下是客户可复制到本机的只读示例。示例仅使用占位域名和占位 Key；客户自行在本机安全配置凭据。知识库清单需要 rag scope，记忆配置清单需要 memory scope。

   ```sh
   MB_BASE='https://memorybear.example.com/v1'
   MB_KEY='sk-service-<YOUR_KEY>'
   MB_SCHEME='Bearer'
   curl -sS -H "Authorization: $MB_SCHEME $MB_KEY" "$MB_BASE/knowledges/knowledges?page=1&pagesize=20"
   curl -sS -H "Authorization: $MB_SCHEME $MB_KEY" "$MB_BASE/memory_config/read_all_config"
   ```

   验证响应同时满足 HTTP 2xx 和业务 `code=0` 后读取 `data`。收到错误时记录调用时间、状态码、业务码和脱敏的提示。
5. **故障排查。** 401 时由管理员本地检查服务地址、凭据配置与有效期；记忆接口返回 403/6010 时，用 `mb_admin_end_user_mapping` 精确核对终端用户是否属于当前工作空间。其他 403 核对所需 scope 与资源授权。权限探测成功但所需工具未出现时，检查插件相应的 scope 开关。429 时按 `Retry-After` 退避，降低并发；日额度耗尽则等待重置或由管理员调整额度。解析失败时以 `mb_admin_doc_status` 的 `document_id` 核对 `parse_state`、`progress_msg`、`chunk_num`，记录失败的资料与原因，再安排修复。解析中继续跟踪，提交成功只表示受理。
6. **支持联系人。** 留出「客户管理员 / 交付负责人 / 技术支持渠道 / 服务时段」占位栏。提交支持单时附上述诊断信息及必要的资源名称，省略凭据和客户对话原文。

有导出工具的交付或管理员角色需要文件时可用 `mb_admin_export_markdown`。用户要求导出时，以占位符版本的指南作为 `content` 并传 `filename`，省略 `confirm` 调用预览，列出实际调用的工具名、返回的 `dry_run: true`、路径、大小、新建或覆盖影响，等用户明确回复“确认”后，才以原参数加 `confirm: true` 执行。内容和文件名须与预览一致。
