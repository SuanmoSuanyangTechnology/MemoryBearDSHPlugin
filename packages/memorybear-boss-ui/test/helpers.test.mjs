import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTIONS, BEARS, DEMO_SCENES, actionMessageTitle, actionPrompt, groupTurns, hasTextConfirmation, mapBear, metricDisplay,
  quoteContext, quotedMessage, quotePreview,
  renderInlineMarkdown, renderMarkdown, reportParts, sessionTime, sessionTitle, shortStatusReason, shouldShowReportFollowUp, sortSessions,
  shouldShowTextConfirmation, splitTurnReplies, stuckStatus, stuckThresholdMs,
} from "../public/helpers.mjs";

test("按预设、中文熊名和表情识别小熊", () => {
  assert.deepEqual(BEARS.map(bear => bear.id), [
    "memorybear-lead", "memorybear-kb", "memorybear-memory", "memorybear-config",
    "memorybear-demo", "memorybear-delivery-ops",
  ]);
  assert.equal(mapBear("📚 知识库熊：盘点知识库").id, "memorybear-kb");
  assert.equal(mapBear({ label: "📋 交付熊：空间巡检", presetId: "unknown" }).key, "delivery");
  assert.equal(mapBear({ agentPreset: "memorybear-config", label: "📋 交付熊" }).emoji, "⚙️");
  assert.equal(mapBear({ description: "🧠 抽查用户画像" }).name, "记忆熊");
  assert.equal(mapBear("由 memorybear-delivery-ops 完成").avatar, "/assets/bear-delivery.png");
  assert.equal(mapBear("记忆熊老板版：检查空间"), null);
  assert.equal(mapBear("memorybear-kb-legacy"), null);
});

test("演示动作使用所选场景和人数，一次确认后完成召回验证", () => {
  assert.deepEqual(Object.keys(ACTIONS), ["demo", "kb", "repair", "eval"]);
  assert.deepEqual(Object.values(ACTIONS).map(action => action.bear), ["demo", "kb", "kb", "kb"]);
  const defaultPrompt = actionPrompt("demo");
  assert.match(defaultPrompt, /^一键生成演示数据：电商客服售后 × 1 人\n\n请派给/);
  assert.match(defaultPrompt, /场景=电商客服售后，人数=1/);
  assert.match(defaultPrompt, /创建用户、写入对话和召回验证作为一套冻结计划.*一次汇总给我确认/);
  assert.match(defaultPrompt, /我确认一次后，按原参数依序连续执行到召回验证完成/);
  assert.match(defaultPrompt, /仅在出现计划外情况时暂停.*重新预览和确认/);
  assert.match(defaultPrompt, /预览与报告均用简短说明和小表格，不贴 JSON/);
  for (const scene of DEMO_SCENES) {
    const prompt = actionPrompt("demo", { scene, count: 3 });
    assert.equal(prompt.split("\n")[0], `一键生成演示数据：${scene} × 3 人`);
    assert.ok(prompt.includes(`场景=${scene}，人数=3`));
    assert.match(prompt, /🎤 演示熊.*mb-demo-data.*浅档.*3 场×2 条.*「测试-」.*不带 confirm/);
  }
  assert.throws(() => actionPrompt("demo", { scene: "无此场景" }), /请选择演示场景/);
  assert.throws(() => actionPrompt("demo", { count: 4 }), /1–3 人/);
});

test("建库动作校验主题并保护已有知识库，一次确认后完成检索验收", () => {
  const prompt = actionPrompt("kb", { topic: "  售后退换货政策  " });
  assert.match(prompt, /^一键建设知识库：测试-售后退换货政策\n\n请派给/);
  assert.match(prompt, /📚 知识库熊.*mb-kb-launch.*「测试-售后退换货政策」/);
  assert.match(prompt, /不要改动或删除已有知识库，尤其是「产品帮助中心」/);
  assert.match(prompt, /2–3 篇.*文本文档.*导入.*解析.*3 个业务问题验收检索/);
  assert.match(prompt, /建库、导入、解析和检索验收作为一套冻结计划/);
  assert.match(prompt, /逐项实调.*预览（不带 confirm）/);
  assert.match(prompt, /依赖新库或文档 ID 的写入用占位 ID 实调预览.*一次汇总给我确认/);
  assert.match(prompt, /我确认一次后，按计划顺序连续执行到检索验收完成.*仅用上一步返回的真实 ID 替换对应占位符/);
  assert.match(prompt, /仅在出现计划外情况时暂停.*重新预览和确认/);
  assert.match(prompt, /预览与报告均用简短说明和小表格，不贴 JSON/);
  assert.throws(() => actionPrompt("kb"), /请输入知识库主题/);
  assert.throws(() => actionPrompt("kb", { topic: "  " }), /请输入知识库主题/);
  const limit = "熊".repeat(40);
  assert.ok(actionPrompt("kb", { topic: ` ${limit} ` }).includes(`「测试-${limit}」`));
  assert.throws(() => actionPrompt("kb", { topic: `${limit}熊` }), /最多 40 个字符/);
});

test("修复和只读评测限于测试库，修复合并为一次确认", () => {
  const repairPrompt = actionPrompt("repair");
  assert.match(repairPrompt, /^一键修复知识库\n\n请派给/);
  assert.match(repairPrompt, /mb-kb-repair.*「测试-」.*修复动作仅限重解析/);
  assert.match(repairPrompt, /所有需重解析的文档逐项实调预览（不带 confirm）.*合并为一份预览.*只请我确认一次/);
  assert.match(repairPrompt, /确认后按原预览参数重解析并复查/);
  assert.match(actionPrompt("eval"), /^一键问答评测\n\n请派给/);
  assert.match(actionPrompt("eval"), /mb-faq-eval.*「测试-」.*最新一个.*5 题.*只读.*命中率/);
});

test("一键办事只用已知提示词的首行作为气泡标题", () => {
  for (const kind of Object.keys(ACTIONS)) {
    const prompt = actionPrompt(kind, { topic: "老板 UI" });
    assert.equal(actionMessageTitle(prompt), prompt.split("\n")[0]);
  }
  assert.equal(actionMessageTitle("请派给 📚 知识库熊，使用 mb-kb-launch 技能，建立测试库。"), "一键建设知识库");
  assert.equal(actionMessageTitle("一键修复知识库\n\n先解释一下这项操作。"), null);
  assert.equal(actionMessageTitle("普通提问\n\n第二段"), null);
});

test("引用预览保留首句，最多 60 个字符", () => {
  assert.equal(quotePreview("**3 份**文档已导入。\n还有后续说明。"), "3 份文档已导入。");
  assert.equal(quotePreview("已导入\n3 份文档。后续说明。"), "已导入 3 份文档。");
  assert.equal(quotePreview("### 文档验收\n\n已导入 3 份。"), "文档验收");
  assert.equal(quotePreview("共计 3.5 万条。下一句。"), "共计 3.5 万条。");
  assert.equal(quotePreview("熊".repeat(59) + "🐻尾句"), "熊".repeat(59) + "…");
  assert.equal(quotePreview("熊".repeat(59) + "🐻"), "熊".repeat(59) + "🐻");
});

test("引用发在提问前，保留报告正文和多行问题", () => {
  const report = "**3 份**文档已导入。\n\n问题：\n其中 1 份仍在解析。";
  const question = "解析结果怎么样？\n再给一个例子。";
  const text = quoteContext(report, question);
  assert.equal(text, "背景（上一份报告摘录）\n> **3 份**文档已导入。\n> \n> 问题：\n> 其中 1 份仍在解析。\n\n问题：\n" + question);
  assert.deepEqual(quotedMessage(text), { excerpt: report, question });
  assert.equal(sessionTitle(text), "解析结果怎么样？");
  assert.equal(sessionTitle("背景（上一份报告摘录） > 3 份文档已导入。…"), "引用报告追问");
  assert.equal(quoteContext(" \n ", question), question);
  assert.equal(quotedMessage(question), null);
});

test("引用正文限制在 2000 个字符内，不截断代理对或提问", () => {
  const report = "🐻".repeat(2001);
  const question = "接着问";
  assert.deepEqual(quotedMessage(quoteContext(report, question)), {
    excerpt: "🐻".repeat(1999) + "…",
    question,
  });
});

test("会话标题提取首行并兼容旧的一键办事标题", () => {
  assert.equal(sessionTitle(actionPrompt("kb", { topic: "老板UI" })), "一键建设知识库：测试-老板UI");
  assert.equal(sessionTitle("  查看可用知识库列表  "), "查看可用知识库列表");
  assert.equal(sessionTitle("一键建设知识库：测试-UI 请派给 📚 知识库熊"), "一键建设知识库：测试-UI");
  assert.equal(sessionTitle("一键修复知识库 请派给 📚 知"), "一键修复知识库");
  assert.equal(sessionTitle("一键问答评测 请派"), "一键问答评测");
  assert.equal(sessionTitle(" 请派给 📚 知识库熊，使用 mb-kb-launch…"), "一键建设知识库");
  assert.equal(sessionTitle("请派给 🎤 演示熊，使用 mb-demo-data 技能，在当前测试空间生成演示数据。"), "一键生成演示数据");
  assert.equal(sessionTitle("请派给 📚 知识库熊，使用 mb-kb-repair 技能"), "一键修复知识库");
  assert.equal(sessionTitle("请派给 📚 知识库熊，使用 mb-faq-eval 技能"), "一键问答评测");
  assert.equal(sessionTitle("请派给 📚 知识库熊，使用 mb-"), "知识库熊任务");
  assert.equal(sessionTitle("请派给知识库熊：查看可用知识库列表"), "查看可用知识库列表");
  assert.equal(sessionTitle(undefined), "新对话");
});

test("Markdown 首段保留数字加粗，表格保留数值对齐和状态", () => {
  const html = renderMarkdown([
    "**7 个** 知识库正在服务。",
    "",
    "| 知识库 | 文档数 | 状态 |",
    "| --- | ---: | --- |",
    "| **帮助中心** | 0 | 待上传文档 |",
    "| `A\\|B` | 1,024 | 健康 |",
    "",
    "需要追踪解析情况。",
  ].join("\n"));
  assert.match(html, /^<p class="conclusion"><strong>7 个<\/strong>/);
  assert.match(html, /<div class="table-wrap" tabindex="0" role="group" aria-label="报告表格"><table><thead><tr>/);
  assert.match(html, /<th scope="col" class="n numeric">文档数<\/th>/);
  assert.match(html, /<td><strong>帮助中心<\/strong><\/td><td class="n numeric">0<\/td>/);
  assert.match(html, /<span class="chip a">待上传文档<\/span>/);
  assert.match(html, /<code>A\|B<\/code><\/td><td class="n numeric">1,024<\/td>/);
  assert.match(html, /<span class="chip g">健康<\/span>/);
  assert.match(html, /<\/tbody><\/table><\/div>\n<p>需要追踪解析情况。<\/p>$/);
});

test("表格保留显式对齐，数字列含空值时仍标记数值宽度", () => {
  const html = renderMarkdown([
    "| 文档数 | 分块数 | 命中率 | 说明 |",
    "| :--- | :---: | --- | ---: |",
    "| 3 | 56 | 100% | 完成 |",
    "| — | | 0% | 待复核 |",
  ].join("\n"));
  assert.match(html, /<th scope="col" class="numeric">文档数<\/th>/);
  assert.match(html, /<th scope="col" class="c numeric">分块数<\/th>/);
  assert.match(html, /<th scope="col" class="n numeric">命中率<\/th>/);
  assert.match(html, /<th scope="col" class="n">说明<\/th>/);
});

test("内联 Markdown 渲染预览说明并转义 HTML", () => {
  assert.equal(
    renderInlineMarkdown("请回复 **「确认」** 或 `取消 <执行>`。<script>"),
    "请回复 <strong>「确认」</strong> 或 <code>取消 &lt;执行&gt;</code>。&lt;script&gt;",
  );
});

test("超过八行的代码块折叠为查看参数，八行及以下直接显示", () => {
  const short = Array(8).fill("  []").join("\n");
  const long = Array(9).fill('{"x":"<script>"}').join("\n");
  const folded = Array(9).fill("{&quot;x&quot;:&quot;&lt;script&gt;&quot;}").join("\n");
  assert.equal(renderMarkdown(`\`\`\`json\n${short}\n\`\`\``), `<pre><code>${short}</code></pre>`);
  assert.equal(renderMarkdown(`\`\`\`\n${short}\n`), `<pre><code>${short}\n</code></pre>`);
  assert.equal(
    renderMarkdown(`~~~json\n${long}\n~~~\n\n后续说明。`),
    `<details class="parameter-details"><summary>查看参数</summary><pre><code>${folded}</code></pre></details>\n<p class="conclusion">后续说明。</p>`,
  );
});

test("报告提取开头标题并保留正文，没有独立标题时使用会话标题", () => {
  assert.deepEqual(reportParts("\r\n## **知识库清单** ##\r\n\r\n实际共有 8 个。", "查看工作空间"), {
    title: "**知识库清单**", body: "实际共有 8 个。",
  });
  assert.deepEqual(reportParts("**知识库清单**\n\n实际共有 8 个。", "查看工作空间"), {
    title: "**知识库清单**", body: "实际共有 8 个。",
  });
  for (const text of ["**8 个知识库** 已启用。", "**8 个知识库**", "\`\`\`sh\n# 注释\n\`\`\`"]) {
    assert.deepEqual(reportParts(text, "查看工作空间"), { title: "查看工作空间", body: text });
  }
});

test("当前会话与报告归属为同一只熊时隐藏继续问操作", () => {
  const [lead, kb] = BEARS;
  assert.equal(shouldShowReportFollowUp(lead, lead), false);
  assert.equal(shouldShowReportFollowUp(kb, { ...kb }), false);
  assert.equal(shouldShowReportFollowUp(lead, kb), true);
});

test("轮次进行中显示普通状态，结束后仅最后一条已提交的非工具回复成为报告", () => {
  const replies = [
    { phase: "committed", step: 1, text: "已交给 📚 知识库熊。" },
    { phase: "committed", step: 2, text: "正在汇总。" },
    { phase: "committed", step: 3, text: "共找到 8 个知识库。" },
    { phase: "committed", step: 4, text: "已记录工具结果。" },
    { phase: "delta", step: 5, text: "流式文字" },
    { phase: "committed", step: 6, text: " " },
  ];
  const toolSteps = new Set([1, 4]);
  assert.deepEqual(splitTurnReplies(replies, toolSteps, false), {
    status: "已交给 📚 知识库熊。\n\n正在汇总。\n\n共找到 8 个知识库。\n\n已记录工具结果。\n\n流式文字",
    final: "", finalReply: undefined,
  });
  assert.deepEqual(splitTurnReplies(replies, toolSteps, true), {
    status: "已交给 📚 知识库熊。\n\n正在汇总。\n\n已记录工具结果。\n\n流式文字",
    final: "共找到 8 个知识库。", finalReply: replies[2],
  });
  assert.deepEqual(splitTurnReplies(replies.slice(0, 1), toolSteps, true), {
    status: "已交给 📚 知识库熊。", final: "", finalReply: undefined,
  });
});

test("只有工具步骤文字时，保留最后一条已提交的确认预览", () => {
  const preview = { phase: "committed", step: 2, text: "预览已生成。请回复 **「确认」**。" };
  const replies = [{ phase: "committed", step: 1, text: "正在读取。" }, preview];
  const toolSteps = new Set([1, 2]);
  assert.deepEqual(splitTurnReplies(replies, toolSteps, false), {
    status: `正在读取。\n\n${preview.text}`, final: "", finalReply: undefined,
  });
  assert.deepEqual(splitTurnReplies(replies, toolSteps, true), {
    status: "正在读取。", final: preview.text, finalReply: preview,
  });
});

const committed = (step, text) => ({ phase: "committed", step, text });
const delegation = (name = "subagent") => ({ name, state: "completed", step: 1 });

function runtimeTurn(number, { user, replies = [], tools = [], tasks = [], active = false } = {}) {
  return {
    number, active, ended: !active, users: new Map(user ? [[number, user]] : []),
    replies: new Map(replies.entries()), tools: new Map(tools.entries()), tasks: new Map(tasks.entries()),
  };
}

test("总管熊结束后继续显示派活状态，直至子熊和通知轮次均结束", () => {
  const handoff = "已交给 🧠 记忆熊查询…";
  const final = "当前空间共有 65 位用户，由 🧠 记忆熊查询完成。";
  const root = runtimeTurn(1, {
    user: "现在空间里有多少位用户？", replies: [committed(2, handoff)], tools: [delegation()],
    tasks: [{ state: "running" }],
  });
  const [pending] = groupTurns([root]);
  assert.equal(pending.running, true);
  assert.equal(pending.ended, false);
  assert.equal(pending.status, handoff);
  assert.equal(pending.final, "");

  const [withoutTasks] = groupTurns([{ ...root, tasks: new Map() }]);
  assert.equal(withoutTasks.waitingForNotification, true);
  assert.equal(withoutTasks.status, handoff);
  assert.equal(withoutTasks.final, "");
  const asciiHandoff = committed(2, "已交给 🧠 记忆熊查询...");
  const [asciiGap] = groupTurns([{ ...root, replies: new Map([[0, asciiHandoff]]), tasks: new Map() }]);
  assert.equal(asciiGap.waitingForNotification, true);
  assert.equal(asciiGap.final, "");

  const notification = runtimeTurn(2, { replies: [committed(1, final)], active: true });
  const [childPending] = groupTurns([root, { ...notification, active: false, ended: true }]);
  assert.equal(childPending.running, true);
  assert.equal(childPending.final, "");

  root.tasks.get(0).state = "completed";
  const [betweenTurns] = groupTurns([root]);
  assert.equal(betweenTurns.running, false);
  assert.equal(betweenTurns.waitingForNotification, true);
  assert.equal(betweenTurns.final, "");

  const [notifying] = groupTurns([root, notification]);
  assert.equal(notifying.running, true);
  assert.equal(notifying.final, "");
  assert.equal(notifying.status, `${handoff}\n\n${final}`);

  const finishedNotification = { ...notification, active: false, ended: true };
  const [finished] = groupTurns(Object.freeze([Object.freeze(root), Object.freeze(finishedNotification)]));
  assert.equal(finished.root, root);
  assert.deepEqual(finished.turns, [root, finishedNotification]);
  assert.deepEqual(finished.tasks, [...root.tasks.values()]);
  assert.equal(finished.running, false);
  assert.equal(finished.ended, true);
  assert.equal(finished.waitingForNotification, false);
  assert.equal(finished.status, handoff);
  assert.equal(finished.final, final);
  assert.equal(finished.finalTurn, finishedNotification);
});

test("message_bot 派活结束后等待通知，直到提交报告", () => {
  const handoff = "已交给资料熊，按已确认的冻结计划执行至检索验收完成。";
  const dispatch = runtimeTurn(1, {
    user: "确认", replies: [committed(1, handoff)], tools: [delegation("message_bot")],
  });
  const [pending] = groupTurns([dispatch]);
  assert.equal(pending.waitingForNotification, true);
  assert.equal(pending.status, handoff);
  assert.equal(pending.final, "");
  assert.equal(shouldShowTextConfirmation(pending, true), false);

  const report = "已创建 3 篇文档，检索验收 3 题全部命中。";
  const notification = runtimeTurn(2, { replies: [committed(1, report)] });
  const [finished] = groupTurns([dispatch, notification]);
  assert.equal(finished.waitingForNotification, false);
  assert.equal(finished.status, handoff);
  assert.equal(finished.final, report);
});

test("派活回复点名知识库熊时，无工具记录也等待通知", () => {
  const handoff = "已交给 📚 知识库熊，按已确认的冻结计划执行至检索验收完成。";
  const dispatch = runtimeTurn(1, { user: "确认", replies: [committed(1, handoff)] });
  const streaming = runtimeTurn(2, { replies: [{ phase: "delta", step: 1, text: "正在汇总…" }], active: true });
  for (const turns of [[dispatch], [dispatch, streaming]]) {
    const [group] = groupTurns(turns);
    assert.equal(group.waitingForNotification, true);
    assert.match(group.status, /^已交给 📚 知识库熊/u);
    assert.equal(group.final, "");
  }
});

test("同轮后续报告成为最终回复，预览和派活保留为进度", () => {
  const preview = "准备建库。请回复「确认」。";
  const handoff = "已交给 📚 知识库熊执行。";
  const report = "已完成检索验收。";
  const root = runtimeTurn(1, {
    user: "建设知识库。", replies: [committed(1, preview), committed(2, handoff), committed(3, report)],
  });
  const [finished] = groupTurns([root]);
  assert.equal(finished.waitingForNotification, false);
  assert.equal(finished.status, `${preview}\n\n${handoff}`);
  assert.equal(finished.final, report);

  const progress = "正在核对检索结果。";
  root.replies.set(2, committed(3, progress));
  root.tools.set(0, { name: "read", step: 3, state: "completed" });
  const [withToolProgress] = groupTurns([root]);
  assert.equal(withToolProgress.waitingForNotification, false);
  assert.equal(withToolProgress.status, `${preview}\n\n${handoff}\n\n${progress}`);
  assert.equal(withToolProgress.final, "");
});

test("多次通知轮次共用一条进度，保留最后一次答复", () => {
  const root = runtimeTurn(1, {
    user: "检查工作空间。", replies: [committed(2, "已请 📋 交付熊开始巡检。")], tools: [delegation()],
    tasks: [{ state: "completed" }],
  });
  const firstNotification = runtimeTurn(2, {
    replies: [committed(2, "已交给 📚 知识库熊补查文档。")], tools: [delegation()], tasks: [{ state: "failed" }],
  });
  const secondNotification = runtimeTurn(3, { replies: [committed(1, "巡检完成。文档检查失败。")] });
  const turns = [root, firstNotification, secondNotification];
  const [group] = groupTurns(turns);
  assert.deepEqual(group.turns, turns);
  assert.equal(group.status, "已请 📋 交付熊开始巡检。\n\n已交给 📚 知识库熊补查文档。");
  assert.equal(group.final, "巡检完成。文档检查失败。");
});

test("通知轮次提供确认预览，确认后的 send_message 通知合并到确认气泡", () => {
  const preview = "将创建 3 篇文档。请回复「确认」后执行。";
  const request = runtimeTurn(1, { user: "建设知识库。", tasks: [{ state: "completed" }] });
  const previewNotification = runtimeTurn(2, {
    replies: [{ ...committed(1, preview), userCount: 0 }], tools: [{ name: "read", step: 1, state: "completed" }],
  });
  const confirmation = runtimeTurn(3, {
    user: "确认", replies: [committed(2, "已转达确认给 📚 知识库熊。")], tools: [delegation("send_message")],
    tasks: [{ state: "running" }],
  });
  const notification = runtimeTurn(4, { replies: [committed(1, "已创建 3 篇文档。")] });

  const [offered] = groupTurns([request, previewNotification]);
  assert.equal(shouldShowTextConfirmation(offered, true), true);

  const [previewGroup, executing] = groupTurns([request, previewNotification, confirmation]);
  assert.equal(previewGroup.finalTurn, previewNotification);
  assert.equal(hasTextConfirmation(previewGroup.final), true);
  assert.equal(shouldShowTextConfirmation(previewGroup, false), false);
  assert.equal(executing.running, true);
  assert.equal(executing.waitingForNotification, true);
  assert.equal(executing.final, "");

  confirmation.tasks.get(0).state = "completed";
  const [original, executed] = groupTurns([request, previewNotification, confirmation, notification]);
  assert.deepEqual(original.turns, [request, previewNotification]);
  assert.deepEqual(executed.turns, [confirmation, notification]);
  assert.equal(original.final, preview);
  assert.equal(executed.status, "已转达确认给 📚 知识库熊。");
  assert.equal(executed.final, "已创建 3 篇文档。");
  assert.equal(shouldShowTextConfirmation(original, false), false);
  assert.equal(shouldShowTextConfirmation(executed, true), false);
});

test("同轮后续用户消息、已处理标记及后续报告都会隐藏确认卡", () => {
  const preview = runtimeTurn(1, {
    user: "建设知识库。", replies: [{ ...committed(1, "请回复「确认」后执行。"), userCount: 1 }],
  });
  const [offered] = groupTurns([preview]);
  assert.equal(shouldShowTextConfirmation(offered, true), true);

  const [resolved] = groupTurns([{ ...preview, previewResolved: true }]);
  assert.equal(shouldShowTextConfirmation(resolved, true), false);

  const report = runtimeTurn(2, { replies: [{ ...committed(1, "已完成检索验收。"), userCount: 0 }] });
  const [reported] = groupTurns([preview, report]);
  assert.equal(reported.finalTurn, report);
  assert.equal(shouldShowTextConfirmation(reported, true), false);

  preview.users.set(2, "确认");
  const [answered] = groupTurns([preview]);
  assert.equal(shouldShowTextConfirmation(answered, true), false);
});

test("独立问答各有一份报告，正常即时报告保留派活措辞", () => {
  const first = runtimeTurn(1, { user: "用户数？", replies: [committed(1, "共 65 位。")] });
  const second = runtimeTurn(2, {
    user: "知识库检查结果？", replies: [committed(2, "已请 📚 知识库熊检查。所有文档均可访问。")],
    tools: [delegation()], tasks: [{ state: "completed" }],
  });
  const third = runtimeTurn(3, { user: "简单解释。", replies: [committed(1, "已请同事核对。")] });
  const groups = groupTurns([first, second, third]);
  assert.deepEqual(groups.map(group => group.turns), [[first], [second], [third]]);
  assert.deepEqual(groups.map(group => group.final), [
    "共 65 位。", "已请 📚 知识库熊检查。所有文档均可访问。", "已请同事核对。",
  ]);
});

test("子熊状态未明时保留进度，停止后达到终态", () => {
  const root = runtimeTurn(1, { user: "查询。", tasks: [{ state: "unknown" }] });
  const answer = runtimeTurn(2, { replies: [committed(1, "查询已停止。")] });
  const [unknown] = groupTurns([root, answer]);
  assert.equal(unknown.running, false);
  assert.equal(unknown.ended, false);
  assert.equal(unknown.final, "");

  root.tasks.get(0).state = "stopped";
  const [stopped] = groupTurns([root, answer]);
  assert.equal(stopped.ended, true);
  assert.equal(stopped.final, "查询已停止。");
});

test("Markdown 渲染标题、列表和代码并转义 HTML", () => {
  const html = renderMarkdown([
    "## **检查结果**",
    "- `<img>`",
    "- <script> & '转义'",
    "",
    "2. 继续检查",
    "",
    "```xml",
    "<unsafe>**必须原样显示**</unsafe>",
  ].join("\n"), { lead: false });
  assert.equal(html, [
    "<h2><strong>检查结果</strong></h2>",
    "<ul><li><code>&lt;img&gt;</code></li><li>&lt;script&gt; &amp; &#39;转义&#39;</li></ul>",
    '<ol start="2"><li>继续检查</li></ol>',
    "<pre><code>&lt;unsafe&gt;**必须原样显示**&lt;/unsafe&gt;</code></pre>",
  ].join("\n"));
  assert.equal(renderMarkdown("A | B\n不是分隔符"), '<p class="conclusion">A | B\n不是分隔符</p>');
  assert.equal(renderMarkdown("仅正文", { lead: false }), "<p>仅正文</p>");
});

test("从模型的预览措辞识别确认回复", () => {
  for (const text of [
    "已生成预览。请回复「确认」后执行。",
    "预览已完成后请直接回复 **「确认」**。",
    "如果以上没有问题，请在下方回复 `确认`，我再提交。",
    "若同意，回复：确认。",
    "- 回复『确认』或『取消』。",
    "你只需发送“确认”即可继续。",
    "确认无误的话回复确认后，我会继续。",
  ]) {
    assert.equal(hasTextConfirmation(text), true, text);
  }
});

test("确认状态、否定措辞、说明和示例不会触发预览卡", () => {
  for (const text of [
    "已确认文档可以访问。",
    "请回复确认是否检查过文档。",
    "此步骤无需回复「确认」。",
    "请勿再回复「确认」。",
    "用户已回复「确认」。",
    "文档中有个示例是请回复「确认」。",
    "```\n请回复「确认」\n```",
    "`请回复「确认」` 是流程示例。",
  ]) {
    assert.equal(hasTextConfirmation(text), false, text);
  }
});

test("停滞状态按最后进展时间和阈值计算", () => {
  const turn = { waiting: true, lastProgressAt: 1_000 };
  assert.deepEqual(stuckStatus({ ...turn, now: 120_999 }), { stuck: false, seconds: 119, minutes: 1 });
  assert.deepEqual(stuckStatus({ ...turn, now: 121_000 }), { stuck: true, seconds: 120, minutes: 2 });
  assert.deepEqual(stuckStatus({ ...turn, lastProgressAt: 0, now: 5_000, thresholdMs: 5_000 }), {
    stuck: true, seconds: 5, minutes: 0,
  });
});

test("没有待处理轮次或有效起点时不计停滞时间", () => {
  const turn = { waiting: true, lastProgressAt: 1_000, now: 121_000 };
  const idle = { stuck: false, seconds: 0, minutes: 0 };
  assert.deepEqual(stuckStatus({ ...turn, waiting: false }), idle);
  assert.deepEqual(stuckStatus({ ...turn, lastProgressAt: null }), idle);
  assert.deepEqual(stuckStatus({ ...turn, now: 999 }), idle);
});

test("停滞阈值仅接受 5 至 3600 秒的整数", () => {
  assert.equal(stuckThresholdMs("?stuckAfter=5"), 5_000);
  assert.equal(stuckThresholdMs("?other=1&stuckAfter=30"), 30_000);
  assert.equal(stuckThresholdMs("?stuckAfter=3600"), 3_600_000);
  assert.equal(stuckThresholdMs(""), 120_000);
  for (const value of ["", "4", "3601", "-5", "5.0", "5.5", "1e2", "0xA", "%205", "abc"]) {
    assert.equal(stuckThresholdMs(`?stuckAfter=${value}`), 120_000, value);
  }
});

test("最近对话按更新时间倒序，缺少更新时间时使用创建时间", () => {
  const sessions = [
    { id: "old", updatedAt: 1000, createdAt: 500 },
    { id: "unknown" },
    { id: "created", createdAt: 3000 },
    { id: "updated", updatedAt: 4000, createdAt: 250 },
  ];
  assert.deepEqual(sortSessions(sessions).map(session => session.id), ["updated", "created", "old", "unknown"]);
  assert.deepEqual(sessions.map(session => session.id), ["old", "unknown", "created", "updated"]);
});

test("最近对话显示本地时间，今天用时分，其他日期用月日", () => {
  const now = new Date(2026, 10, 20, 12);
  assert.equal(sessionTime({ updatedAt: +new Date(2026, 10, 20, 0, 4), createdAt: 0 }, now), "00:04");
  assert.equal(sessionTime({ createdAt: +new Date(2026, 10, 19, 23, 58) }, now), "11月19日");
  assert.equal(sessionTime({}, now), "");
});

test("空间概况保留零值和正常状态，为失败值提供占位和原因", () => {
  assert.deepEqual(metricDisplay(0), { text: "0", placeholder: false, reason: "" });
  assert.deepEqual(metricDisplay(1_042), { text: "1,042", placeholder: false, reason: "" });
  assert.deepEqual(metricDisplay(true), { text: "正常", placeholder: false, reason: "" });
  assert.deepEqual(metricDisplay(null, { loading: true }), { text: "…", placeholder: true, reason: "" });
  assert.deepEqual(metricDisplay(false, { reason: "记忆服务不可用", error: "读取失败" }), {
    text: "—", placeholder: true, reason: "记忆服务不可用",
  });
  assert.deepEqual(metricDisplay(null, { error: "读取失败" }), { text: "—", placeholder: true, reason: "读取失败" });
});

test("状态原因隐藏形似 API Key 的内容并限制长度", () => {
  const sample = ["sk", "service", "synthetic_test"].join("-");
  assert.equal(shortStatusReason(`连接失败\n${sample}`, "默认原因"), "连接失败 [已隐藏]");
  assert.equal(shortStatusReason("熊".repeat(90), "默认原因"), "熊".repeat(79) + "…");
  assert.equal(shortStatusReason("  ", "默认原因"), "默认原因");
});
