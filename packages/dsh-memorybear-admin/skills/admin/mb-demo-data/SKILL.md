---
name: mb-demo-data
description: 为当前工作空间生成可追溯的虚构演示对话，按历史时间写入，并用预先选定的问题验证召回。
whenToUse: 需要为客户演示准备有持续情绪变化和可核对事实的专用演示用户时使用。
---

# 演示数据生成

只操作当前 API Key 绑定的一个工作空间。绝不透露、复述或索要完整 API Key。绝不改动或删除计划外对象。创建、写入和同步召回都纳入同一份冻结计划，召回可能留下检索展示卡片。服务 API 没有终端用户删除或数据清理接口。

已有演示用户仅需复验时，用 `mb_admin_end_user_mapping` 核对其内部 UUID 与演示前缀，固定目标、题单与关键词。仅计划逐题的 `mb_admin_memory_read_sync`（`end_user_id`、`message`、`search_switch: "normal"`），同一步实调预览，均省略 `confirm`。说明会记录检索活动及确切次数，等用户对整份计划明确回复“确认”后以原参数加 `confirm: true` 执行，按第 7 步计分。此入口的创建、写入次数均为零。

1. **选样本。** 按用户需求确定场景、人数（默认 1，最多 5）和深度（默认中）。场景无法确定时再请用户选择。下表列出技能目录内的文件名；以加载本技能的内容块给出的资源基目录为准，用只读文件工具 `read` 的 `file_path` 读取该目录下的 `scenarios/<文件名>.md`。

   人设从 `personas/pool.v1.json` 选择；能执行命令时，用 `node <技能目录>/scripts/draw.mjs --state ./.mb-demo/draw-state.json --scenario <场景> --count <人数>` 不放回抽取。同一工作空间的所有抽取共用同一个持久记录文件 `./.mb-demo/draw-state.json`，一次只运行一个抽取，串行执行；脚本没有并发锁，并发运行可能重复，抽取记录不得写入插件安装目录。退出码：0 = 抽到全部或部分人设（输出 `exhausted: true` 表示只抽到部分，须按 `message` 向用户说明并让用户决定）；2 = 完全没有可用人设；1 = 参数或读取错误；不要只凭退出码判断人数是否足够。不能执行命令时，按同样规则手工挑选未用过、指纹未出现过的人设，并在计划里写明 id 与 fingerprint；若能写文件，按脚本相同 JSON 格式把这次抽取追加到 `./.mb-demo/draw-state.json`；若不能写文件，向用户说明本次无法保证跨会话不放回。池用尽时向用户明确说明，不承诺无限不重复；需扩充人设并升级版本号，或确认后重置记录（`--reset --confirm`）。原 7 个场景文件仍可直接读取使用。

   | 场景 | 文件名 | 账号场景段 |
   |---|---|---|
   | 医疗长期复诊 | medical-followup | medical |
   | 电商客服售后 | ecommerce-aftersales | ecommerce |
   | 心理陪伴 | companion | companion |
   | K12 陪学辅导 | k12-tutoring | k12 |
   | 理财与保险 | finance-advisor | finance |
   | 养老陪护 | eldercare | eldercare |
   | 酒店与出行 | hotel-concierge | hotel |
   | 社区公共服务 | community-public-service | community |

2. **先查账号占用。** 新建演示数据时，从 `demo-<scene>-1` 起，对每个候选号实际调用 `mb_admin_end_user_mapping`，只传完整的 `other_id` 精确查询。若 `demo-medical-1` 已有映射，就递增到 `demo-medical-2` 再查，以此类推。只有成功返回空 `items` 的号码可列入计划，下一位从下一号继续。映射查询失败时标“占用未知”，暂停编排。仅做计划或用占位 UUID 预演批量写入也要先查重。`other_name` 用选定的 `other_id` 加虚构昵称。
3. **编排历史并选配置。** 深度按每人计算，消息数合计用户和助手两种角色。浅档固定 3 场×2 条，中档固定 4 场×4 条，深档固定 6 场×6 条。两位患者的中档计划合计 8 场、32 条，分别使用医疗模板中的栗子云和砂糖帆。每场各有用户和助手发言；保留开始、转折和收尾，按模板的相对日选取场次。多人用不同的虚构昵称和细节，各自建答案表。只用虚构资料，按用户自述写具体事实和情绪。每人从模板选 3–6 个能在此次对话找到依据的问题，问题中不写答案；若浅档漏掉某题证据，先换题或在计划前补入相应的对话细节。先从宿主 time-context 取得 Asia/Shanghai 的当地日期和时刻，headless 缺失时注明所用本机时钟，或说明时区并请用户核实。以该本地日期减去所选末次 D+ 天数为 D+0，逐场加回偏移。每条消息填写 ISO 8601 的 `dialog_at`（带 `+08:00`），时间递增，末条不晚于现在；不传时间会落到服务端当前时间。

   调用 `mb_admin_memory_config_list`，按配置名称、说明选候选；用 `mb_admin_memory_config_read` 传候选 `config_id` 和 `section: "emotion"` 核对情绪开关，必要时查 `section: "extracted"`。根据已读设置推荐一个本空间配置并解释与场景的匹配程度。用 `mb_admin_dashboard_dashboard_data` 查 `storage_type`，列明 RAG 同步或 Neo4j 异步，查不到即标未知。
4. **冻结并实调预览。** 为每人准备一次 `mb_admin_end_user_create`，传 `other_id`、`other_name`、`memory_config_id`。每场准备一次 `mb_admin_memory_write`，传上述同一 `other_id` 和完整 `messages`（每条仅含 `role`、`content`、`dialog_at`）。每人每题准备一次 `mb_admin_memory_read_sync`，传同一 `other_id`、`message`、`search_switch: "normal"`。插件执行时才把这个外部标识解析为当前空间内部 UUID；全批省略 `identity_features`，避免自动归并，写入也省略已弃用的 `config_id` 和 `conversation_id`。同一步并行发出上一阶段已定参数的多项预览调用，全部省略 `confirm`，逐项核对 `dry_run: true`。预览不发 HTTP；把完整实参留在本会话，确认后直接复用。

   若选用 `mb_admin_demo_write_batch` 代替逐场写入，顶层必填 `users`。每个用户只含 `end_user_id`（内部 UUID）和 `sessions`；每场只含 `messages`；每条消息只含 `role`（`user` 或 `assistant`）、`content` 和带时区的 `dialog_at`。场次标签 `type_hint`、标题 `title` 和日期 `date` 只保存在计划里。计划内已有演示用户使用核对过的 UUID；待建用户各用一个不同且格式合法的占位 UUID（例如 `00000000-0000-4000-8000-000000000001`）省略 `confirm` 实调预览。预览明确每个占位符对应的建号调用和外部账号；执行时仅用该调用返回并核对过的真实 ID 替换占位符，其余参数不变。禁止带占位 UUID 正式执行。

5. **一次确认整份计划。** 预览用「工具 | 对象 | 次数 | dry_run 是否为 true」小表格汇总实际调用的工具名、次数和 `dry_run`，简述配置、会话日期范围、消息总数以及召回会记录检索活动。完整对话、题单、实参和返回 JSON 留在本会话。估算提交时，一个工具可能发多个 HTTP 请求，按实际请求数留间隔（串行预算平均每秒最多 2 个 API 请求），并预留模型抽取时间；创建及写入也受终端用户配额、QPS 和每日额度影响。用户一次“确认”覆盖全部已预览步骤。新 ID 按第 4 步替换；对象、参数、数量或顺序需要变更，或出现计划外错误、返回不符、重复冲突时，暂停剩余步骤，重新预览并确认。
6. **执行与等待。** 等用户明确回复“确认”后才开始。按建号、写入、等待、召回的顺序执行，每个写调用均带 `confirm: true`。建号前按第 2 步复查已定账号仍空闲，发现占用按重复冲突处理。先创建全部用户，逐个核对返回的 `other_id`、`other_name`、`memory_config_id` 与计划一致，记录服务分配的内部 `id`，确认它们分别指向不同的演示账号。再按会话时间顺序串行写入，或提交已预览并绑定真实 ID 的批量写入，记录每人每场结果和任务数。遇 429 遵从 Retry-After。直接调用若被拒绝，停止本批；待退避结束后，只有未受理项能纳入下一份预览与确认，原批次不追加调用。日限额或配额不足即停。结果不明、映射异常或中途失败就列出已完成/待核实/未发项，不重放已发批次。RAG 同步完成后可核验；Neo4j 返回的 `task_ids` 表示 Celery 已受理，写入状态接口已下线。按创建返回的内部 UUID，用 `mb_admin_memory_display_written`（`end_user_id`、`page: 1`、`pagesize: 20`）核对样本内容。若按时窗抽查，另传 `timezone: "Asia/Shanghai"` 和 ISO 起止值 `start_time`、`end_time`，精确时刻带偏移。抄录返回的本地 ISO 时刻，禁止手算 epoch 毫秒。也可用 `mb_admin_dashboard_end_user_memory_counts`（`end_user_ids`）观察数量。每 10 秒查一次，最多 6 轮，证据出现可提前结束；数量增长不能单独证明每条消息都已抽取。
7. **验证并交付。** 在上述等待后执行同一计划已预览的全部 `mb_admin_memory_read_sync` 问题，逐题比较回答与固定关键词，保留证据。核对活跃编码偏好前，用 `mb_admin_end_user_mapping` 精确查询已建用户的 `other_id`。映射为空时报告“用户不存在或无映射”并跳过偏好召回，匹配后才用该 `other_id` 调用 `mb_admin_preference_recall_full`。`mb_admin_explicit_memory_semantics`、`mb_admin_emotion_tags`、`mb_admin_memory_analytics_user_summary` 均用内部 `end_user_id`，`mb_admin_emotion_overview` 另传 `timezone: "Asia/Shanghai"`。提取依赖模型和配置；待处理、缓存缺失、部分命中和真实未命中分别标注，不把模板预期当作实测。用同款小表格回报实际执行次数（正式执行列填“否”），简述建号数、受理/完成场数、召回得分、最后查验时间及待处理事项；清理范围交给管理后台。
