export const BEARS = [
  { key: "lead", id: "memorybear-lead", name: "总管熊", emoji: "👑", description: "听你说，派活，汇总" },
  { key: "kb", id: "memorybear-kb", name: "知识库熊", emoji: "📚", description: "知识库与文档" },
  { key: "memory", id: "memorybear-memory", name: "记忆熊", emoji: "🧠", description: "用户画像与记忆" },
  { key: "config", id: "memorybear-config", name: "配置熊", emoji: "⚙️", description: "记忆与行业配置" },
  { key: "demo", id: "memorybear-demo", name: "演示熊", emoji: "🎤", description: "演示数据与脚本" },
  { key: "delivery", id: "memorybear-delivery-ops", name: "交付熊", emoji: "📋", description: "巡检、报告与周报" },
].map(bear => ({ ...bear, avatar: `/assets/bear-${bear.key}.png` }));

const BEAR_BY_ID = new Map(BEARS.flatMap(bear => [[bear.id, bear], [bear.key, bear]]));
const PRESET_REFERENCE = /\bmemorybear-(?:delivery-ops|lead|kb|memory|config|demo)(?![\w-])/i;
const BEAR_NAME = /总管熊|知识库熊|记忆熊(?!老板版)|配置熊|演示熊|交付熊/u;
const BEAR_EMOJI = /[👑📚🧠⚙🎤📋]/u;

export function mapBear(...sources) {
  const labels = sources.flatMap(source => typeof source === "string" ? [source] : [
    source?.presetId, source?.preset?.id ?? source?.preset, source?.agentPreset,
    source?.requestedPresetId, source?.key, source?.id, source?.name, source?.label, source?.description,
  ]).filter(value => typeof value === "string");

  for (const label of labels) {
    const id = label.trim().toLowerCase();
    const bear = BEAR_BY_ID.get(id) ?? BEAR_BY_ID.get(id.match(PRESET_REFERENCE)?.[0]);
    if (bear) return bear;
  }
  for (const label of labels) {
    const name = label.match(BEAR_NAME)?.[0];
    const emoji = label.match(BEAR_EMOJI)?.[0];
    const bear = BEARS.find(candidate => candidate.name === name)
      ?? BEARS.find(candidate => emoji && candidate.emoji.startsWith(emoji));
    if (bear) return bear;
  }
  return null;
}

export const ACTIONS = {
  demo: { bear: "demo", title: "一键生成演示数据", description: "造一位演示用户和多段历史对话" },
  kb: { bear: "kb", title: "一键建设知识库", description: "给个主题，建库并填好内容" },
  repair: { bear: "kb", title: "一键修复知识库", description: "找出没读进去的文档并重新解析" },
  eval: { bear: "kb", title: "一键问答评测", description: "抽题测知识库答得准不准" },
};

export const DEMO_SCENES = ["医疗长期复诊", "电商客服售后", "心理陪伴", "K12 陪学辅导", "理财与保险", "养老陪护", "酒店与出行"];
export const DEFAULT_DEMO_SCENE = "电商客服售后";
export const DEMO_COUNTS = [1, 2, 3];

export function actionPrompt(kind, { scene = DEFAULT_DEMO_SCENE, count = DEMO_COUNTS[0], topic } = {}) {
  switch (kind) {
    case "demo":
      if (!DEMO_SCENES.includes(scene)) throw new RangeError("请选择演示场景。");
      if (!DEMO_COUNTS.includes(count)) throw new RangeError("演示人数须为 1–3 人。");
      return `${ACTIONS.demo.title}：${scene} × ${count} 人\n\n`
        + `请派给 🎤 演示熊，使用 mb-demo-data 技能，在当前测试空间生成演示数据。场景=${scene}，人数=${count}，深度=浅档（每人 3 场×2 条）。`
        + "用户昵称以「测试-」开头。自动选择一个与场景匹配的记忆配置，无需再问我选择。"
        + "先查账号占用，把创建用户、写入对话和召回验证作为一套冻结计划，逐项实调预览（不带 confirm），一次汇总给我确认。"
        + "我确认一次后，按原参数依序连续执行到召回验证完成。仅在出现计划外情况时暂停，并为剩余步骤重新预览和确认。"
        + "预览与报告均用简短说明和小表格，不贴 JSON。最后报告实际创建的用户、写入条数和召回命中情况。";
    case "kb": {
      const name = topic?.trim();
      if (!name) throw new RangeError("请输入知识库主题。");
      if ([...name].length > 40) throw new RangeError("知识库主题最多 40 个字符。");
      return `${ACTIONS.kb.title}：测试-${name.replace(/\s+/g, " ")}\n\n`
        + `请派给 📚 知识库熊，使用 mb-kb-launch 技能，在当前测试空间新建一个名为「测试-${name}」的知识库。`
        + "不要改动或删除已有知识库，尤其是「产品帮助中心」。围绕该主题撰写 2–3 篇虚构但合理的文本文档，用自定义文本方式导入，触发解析并跟踪到完成，再用 3 个业务问题验收检索。"
        + "把建库、导入、解析和检索验收作为一套冻结计划。逐项实调写入工具进行预览（不带 confirm），依赖新库或文档 ID 的写入用占位 ID 实调预览。把整套计划的预览一次汇总给我确认。"
        + "我确认一次后，按计划顺序连续执行到检索验收完成，仅用上一步返回的真实 ID 替换对应占位符。仅在出现计划外情况时暂停，并为剩余步骤重新预览和确认。"
        + "预览与报告均用简短说明和小表格，不贴 JSON。最后报告知识库名、文档数、解析状态和检索命中情况。";
    }
    case "repair":
      return `${ACTIONS.repair.title}\n\n`
        + "请派给 📚 知识库熊，使用 mb-kb-repair 技能，只处理当前测试空间内名称以「测试-」开头的知识库，找出解析失败或停滞的文档。"
        + "修复动作仅限重解析。所有需重解析的文档逐项实调预览（不带 confirm），合并为一份预览，只请我确认一次。确认后按原预览参数重解析并复查。没有问题就直接告诉我一切正常。";
    case "eval":
      return `${ACTIONS.eval.title}\n\n`
        + "请派给 📚 知识库熊，使用 mb-faq-eval 技能，对当前测试空间内名称以「测试-」开头的最新一个知识库抽 5 题做只读检索评测。"
        + "用一句结论和小表格给出命中率和改进建议。";
    default:
      throw new RangeError(`未知的一键办事动作：${kind}`);
  }
}

const LEGACY_ACTIONS = new Map([
  ["mb-demo-data", ACTIONS.demo.title],
  ["mb-kb-launch", ACTIONS.kb.title],
  ["mb-kb-repair", ACTIONS.repair.title],
  ["mb-faq-eval", ACTIONS.eval.title],
]);

export function actionMessageTitle(text) {
  const [first, instruction] = text.split(/\r?\n\r?\n(?=请派给 )/, 2);
  const skill = (instruction ?? first).match(/^请派给 [^\r\n]*?[，,]\s*使用 (mb-[\w-]+) 技能/u)?.[1];
  const action = LEGACY_ACTIONS.get(skill);
  if (!action) return null;
  if (!instruction) return action;
  if (first === action || first.startsWith(`${action}：`)) return first;
  return null;
}

const QUOTE_LABEL = "背景（上一份报告摘录）";

function clipText(text, limit) {
  const chars = Array.from(text);
  return chars.length > limit ? `${chars.slice(0, limit - 1).join("").trimEnd()}…` : text;
}

export function shortStatusReason(message, fallback) {
  const text = typeof message === "string" ? message.trim() : "";
  return text ? clipText(text.replace(/sk-service-[A-Za-z0-9_-]+/gi, "[已隐藏]").replace(/\s+/gu, " "), 80) : fallback;
}

const metricNumberFormat = new Intl.NumberFormat("zh-CN");

export function metricDisplay(value, { loading, reason, error } = {}) {
  if (Number.isFinite(value)) return { text: metricNumberFormat.format(value), placeholder: false, reason: "" };
  if (value === true) return { text: "正常", placeholder: false, reason: "" };
  if (loading) return { text: "…", placeholder: true, reason: "" };
  return {
    text: "—", placeholder: true,
    reason: shortStatusReason(reason, shortStatusReason(error, value === false ? "服务连接失败" : "暂未读到该指标")),
  };
}

export function quotePreview(report) {
  const paragraph = report.trim().split(/\r?\n[ \t]*\r?\n/, 1)[0]
    .replace(/^(?:#{1,6}\s+|>\s*|[-+*]\s+|\d+[.)]\s+)/u, "")
    .replace(/\*\*|__|`/g, "").replace(/\s+/gu, " ");
  const firstSentence = paragraph.match(/^.*?(?:[。！？!?]|\.(?=\s|$))/u)?.[0] ?? paragraph;
  return clipText(firstSentence, 60);
}

export function quoteContext(report, question) {
  const excerpt = clipText(report.trim(), 2000);
  if (!excerpt) return question;
  const quoted = excerpt.split(/\r?\n/).map(line => `> ${line}`).join("\n");
  return `${QUOTE_LABEL}\n${quoted}\n\n问题：\n${question}`;
}

export function quotedMessage(text) {
  if (!text.startsWith(`${QUOTE_LABEL}\n`)) return null;
  const [, excerpt, question] = text.slice(QUOTE_LABEL.length + 1).match(/^((?:> [^\n]*\n)+)\n问题：\n([\s\S]+)$/u) ?? [];
  return question ? { excerpt: excerpt.trimEnd().replace(/^> /gm, ""), question } : null;
}

export function sessionTitle(title) {
  const text = title?.trim() ?? "";
  const quote = quotedMessage(text);
  if (!quote && (text === QUOTE_LABEL || text.startsWith(`${QUOTE_LABEL} >`))) return "引用报告追问";
  const first = (quote?.question ?? text).split(/\r?\n/, 1)[0].trim();
  const promptBody = first.search(/\s+请(?:派(?:给|$)|$)/u);
  if (promptBody !== -1 && Object.values(ACTIONS).some(({ title }) => first.startsWith(title))) {
    return first.slice(0, promptBody);
  }
  const delegated = first.match(/^请派给\s*([^，,：:]*)(?:[，,：:]\s*(.*))?$/u);
  if (!delegated) return first || "新对话";
  const [, recipient, content] = delegated;
  if (content) {
    const skill = content.match(/^使用\s+([\w-]+)/u)?.[1];
    const action = LEGACY_ACTIONS.get(skill);
    if (action) return action;
    if (!/^使用\s+mb-[\w-]*(?:…|\.{3})?$/u.test(content)) return content;
  }
  const bear = mapBear(recipient);
  return bear ? `${bear.name}任务` : recipient.trim() || "新对话";
}

const sessionClock = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function sessionTimestamp({ updatedAt, createdAt }) {
  const timestamp = new Date(updatedAt ?? createdAt ?? NaN).getTime();
  return Number.isNaN(timestamp) ? -Infinity : timestamp;
}

export function sortSessions(sessions) {
  return [...sessions].sort((left, right) => {
    const leftTime = sessionTimestamp(left);
    const rightTime = sessionTimestamp(right);
    return leftTime === rightTime ? 0 : rightTime - leftTime;
  });
}

export function sessionTime(session, now) {
  const timestamp = sessionTimestamp(session);
  if (timestamp === -Infinity) return "";
  const date = new Date(timestamp);
  return date.toDateString() === now.toDateString()
    ? sessionClock.format(date)
    : `${date.getMonth() + 1}月${date.getDate()}日`;
}

const HTML_ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, char => HTML_ENTITIES[char]);
}

const INLINE_MARKDOWN = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|__([^_\n]+)__/g;

export function renderInlineMarkdown(text) {
  let html = "";
  let end = 0;
  for (const match of text.matchAll(INLINE_MARKDOWN)) {
    html += escapeHtml(text.slice(end, match.index));
    const [markup, code, starred, underscored] = match;
    if (code !== undefined) {
      html += `<code>${escapeHtml(code)}</code>`;
    } else {
      html += `<strong>${renderInlineMarkdown(starred ?? underscored)}</strong>`;
    }
    end = match.index + markup.length;
  }
  return html + escapeHtml(text.slice(end));
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.+)$/;
const HEADING_END = /[ \t]+#+[ \t]*$/;
const BOLD_TITLE = /^(?:\*\*[^*]+\*\*|__[^_]+__)$/;
const LEADING_BLANK_LINES = /^(?:[ \t]*\r?\n)+/;
const LIST_ITEM = /^ {0,3}([-+*]|\d+[.)])[ \t]+(.*)$/;
const NUMBER_CELL = /^[+-]?\d+(?:[,，]\d{3})*(?:\.\d+)?[%％]?$/u;
const STATUS_STYLE = new Map([
  ...["健康", "正常", "通过", "已解析", "已完成"].map(value => [value, "g"]),
  ...["待上传文档", "待解析", "处理中", "待处理", "需关注", "异常", "解析失败"].map(value => [value, "a"]),
]);

function isFenceClose(line, marker) {
  const closing = line.match(FENCE);
  return closing && closing[1][0] === marker[0] && closing[1].length >= marker.length && !closing[2].trim();
}

function tableCells(line) {
  if (!line || !/(?<!\\)\|/.test(line)) return null;
  return line.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/)
    .map(cell => cell.trim().replace(/\\\|/g, "|"));
}

function renderTable(headers, dividers, rows) {
  const columns = dividers.map((divider, index) => {
    const values = rows.map(row => row[index]).filter(value => value && !/^[-—–]+$/u.test(value));
    const numeric = values.length && values.every(value => NUMBER_CELL.test(value));
    const left = divider.startsWith(":");
    const right = divider.endsWith(":");
    const align = right && left ? "c" : !left && (right || numeric) ? "n" : "";
    const classes = [align, numeric && "numeric"].filter(Boolean).join(" ");
    return classes ? ` class="${classes}"` : "";
  });
  const header = headers.map((value, index) => `<th scope="col"${columns[index]}>${renderInlineMarkdown(value)}</th>`).join("");
  const body = rows.map(row => {
    const cells = headers.map((heading, index) => {
      const value = row[index] ?? "";
      const status = /状态|进度/.test(heading) && STATUS_STYLE.get(value);
      const content = status ? `<span class="chip ${status}">${escapeHtml(value)}</span>` : renderInlineMarkdown(value);
      return `<td${columns[index]}>${content}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  return `<div class="table-wrap" tabindex="0" role="group" aria-label="报告表格"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function reportParts(text, fallbackTitle) {
  const [first, ...rest] = text.replace(LEADING_BLANK_LINES, "").split(/\r?\n/);
  const body = rest.join("\n").replace(LEADING_BLANK_LINES, "");
  const heading = first.match(HEADING)?.[2].replace(HEADING_END, "").trim();
  if (heading) return { title: heading, body };
  const boldTitle = first.trimEnd();
  if (rest[0]?.trim() === "" && body && BOLD_TITLE.test(boldTitle)) return { title: boldTitle, body };
  return { title: fallbackTitle, body: text };
}

export function shouldShowReportFollowUp(sessionBear, reportBear) {
  return sessionBear.id !== reportBear.id;
}

export function renderMarkdown(text = "", { lead = true } = {}) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let paragraph = [];
  const finishParagraph = () => {
    if (!paragraph.length) return;
    const className = lead ? ' class="conclusion"' : "";
    blocks.push(`<p${className}>${renderInlineMarkdown(paragraph.join("\n"))}</p>`);
    paragraph = [];
    lead = false;
  };

  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    const fence = line.match(FENCE);
    const heading = line.match(HEADING);
    const item = line.match(LIST_ITEM);
    const headers = tableCells(line);
    const dividers = headers && tableCells(lines[index + 1]);
    if (!line.trim()) {
      finishParagraph();
      index++;
    } else if (fence) {
      finishParagraph();
      const snippet = [];
      for (index++; index < lines.length && !isFenceClose(lines[index], fence[1]); index++) {
        snippet.push(lines[index]);
      }
      const code = `<pre><code>${escapeHtml(snippet.join("\n"))}</code></pre>`;
      const lineCount = snippet.length - Number(index === lines.length && snippet.at(-1) === "");
      blocks.push(lineCount > 8 ? `<details class="parameter-details"><summary>查看参数</summary>${code}</details>` : code);
      index++;
    } else if (heading) {
      finishParagraph();
      const level = heading[1].length;
      const content = renderInlineMarkdown(heading[2].replace(HEADING_END, ""));
      blocks.push(`<h${level}>${content}</h${level}>`);
      index++;
    } else if (dividers && dividers.length === headers.length && dividers.every(cell => /^:?-{3,}:?$/.test(cell))) {
      finishParagraph();
      const rows = [];
      index += 2;
      while (index < lines.length) {
        const row = tableCells(lines[index]);
        if (!row) break;
        rows.push(row);
        index++;
      }
      blocks.push(renderTable(headers, dividers, rows));
    } else if (item) {
      finishParagraph();
      const ordered = /^\d/.test(item[1]);
      const tag = ordered ? "ol" : "ul";
      const start = ordered && parseInt(item[1], 10) !== 1 ? ` start="${parseInt(item[1], 10)}"` : "";
      const items = [];
      while (index < lines.length) {
        const next = lines[index].match(LIST_ITEM);
        if (!next || /^\d/.test(next[1]) !== ordered) break;
        items.push(`<li>${renderInlineMarkdown(next[2])}</li>`);
        index++;
      }
      blocks.push(`<${tag}${start}>${items.join("")}</${tag}>`);
    } else {
      paragraph.push(line.trim());
      index++;
    }
  }
  finishParagraph();
  return blocks.join("\n");
}

const REPLY_CONFIRM = /(?:回复|回覆|答复|发送|输入|键入)[ \t:：]*(?:「确认」|『确认』|“确认”|‘确认’|"确认"|'确认'|`确认`|确认(?=$|[ \t)）]|后|即可|就|以继续))/u;
const NEGATIVE_OR_EXAMPLE = /无需|无须|不用|不必|不需要|不要|禁止|请勿|示例|例如|范例|比如/u;
const DIRECTIVE_CONTEXT = /(?:请|需要(?:你|您)|只需|可以|直接|明确|后|时|的话|同意|没问题|无误)(?:\s*(?:您|你|在下方|在对话中|直接|明确))*\s*$/u;

export function hasTextConfirmation(text) {
  let fence;
  for (const line of text.split(/\r?\n/)) {
    if (fence) {
      if (isFenceClose(line, fence)) fence = undefined;
      continue;
    }
    fence = line.match(FENCE)?.[1];
    if (fence) continue;

    const plain = line.replace(/`([^`]+)`/g, (markup, code) => code === "确认" ? markup : "").replace(/\*\*|__/g, "");
    if (plain.split(/[。！？!?；;，,]/u).some(clause => {
      const reply = clause.match(REPLY_CONFIRM);
      if (!reply) return false;
      const before = clause.slice(0, reply.index).trimStart()
        .replace(/^(?:>\s*|[-+*]\s+|\d+[.)]\s+|#{1,6}\s+)/, "").trim();
      return !NEGATIVE_OR_EXAMPLE.test(before) && (!before || DIRECTIVE_CONTEXT.test(before));
    })) return true;
  }
  return false;
}

const HANDOFF = /^(?:已交给|已请|已转达)[^\r\n。！？.!?…]*[。！？.!?…]*$/u;
const DISPATCH_TOOLS = new Set(["subagent", "send_message", "message_bot"]);

function isHandoff(text, dispatched) {
  const line = text.trim();
  return HANDOFF.test(line) && (dispatched || Boolean(mapBear(line)));
}

function isCommittedReply({ phase, text }) {
  return phase === "committed" && text.trim() !== "";
}

export function splitTurnReplies(replies, toolSteps, ended, dispatched = false) {
  const visible = replies.filter(({ text }) => text.trim());
  let finalReply;
  if (ended) {
    const handoff = visible.findLastIndex(reply => isCommittedReply(reply) && isHandoff(reply.text, dispatched));
    const candidates = visible.slice(handoff + 1);
    finalReply = candidates.findLast(({ phase, step }) => phase === "committed" && !toolSteps.has(step));
    if (!finalReply) {
      const last = candidates.findLast(isCommittedReply);
      if (last && hasTextConfirmation(last.text)) finalReply = last;
    }
  }
  return {
    status: visible.filter(reply => reply !== finalReply).map(({ text }) => text).join("\n\n"),
    final: finalReply?.text ?? "",
    finalReply,
  };
}

export function groupTurns(turns) {
  const groups = [];
  for (const turn of turns) {
    if (!groups.length || turn.users.size) groups.push([]);
    groups.at(-1).push(turn);
  }

  return groups.map((members) => {
    const tasks = members.flatMap(turn => [...turn.tasks.values()]);
    const running = members.some(turn => turn.active) || tasks.some(task => task.state === "running");
    const ended = !running && members.every(turn => turn.ended)
      && tasks.every(task => ["completed", "failed", "stopped"].includes(task.state));
    const parts = members.map(turn => ({ turn, replies: [...turn.replies.values()] }));
    const latestReply = parts.findLast(part => part.replies.some(isCommittedReply));
    const latestText = latestReply?.replies.findLast(isCommittedReply).text;
    const tools = latestReply ? [...latestReply.turn.tools.values()].filter(tool => !tool.sessionId) : [];
    const dispatched = tools.some(tool => tool.state === "completed" && DISPATCH_TOOLS.has(tool.name));
    const waitingForNotification = latestText != null && isHandoff(latestText, dispatched);
    // Steps are scoped to a runtime turn, so only tools from the final candidate's turn count.
    const toolSteps = new Set(tools.map(tool => tool.step).filter(step => step != null));
    const statuses = [];
    let finalReply;
    let finalTurn;
    for (const part of parts) {
      const split = splitTurnReplies(part.replies, toolSteps, ended && part === latestReply && !waitingForNotification, dispatched);
      if (split.status) statuses.push(split.status);
      if (split.finalReply) {
        finalReply = split.finalReply;
        finalTurn = part.turn;
      }
    }
    return {
      root: members[0], turns: members, tasks, running, ended, waitingForNotification,
      status: statuses.join("\n\n"), final: finalReply?.text ?? "", finalReply, finalTurn,
    };
  });
}

export function shouldShowTextConfirmation(group, latest) {
  return Boolean(latest && !group.waitingForNotification && group.final && !group.finalTurn.previewResolved
    && group.finalReply.userCount === group.finalTurn.users.size && hasTextConfirmation(group.final));
}

const DEFAULT_STUCK_THRESHOLD_MS = 120_000;

export function stuckThresholdMs(search) {
  const value = new URLSearchParams(search).get("stuckAfter");
  if (value === null || !/^\d+$/.test(value)) return DEFAULT_STUCK_THRESHOLD_MS;
  const seconds = Number(value);
  return seconds >= 5 && seconds <= 3600 ? seconds * 1000 : DEFAULT_STUCK_THRESHOLD_MS;
}

export function stuckStatus({ waiting, lastProgressAt, now, thresholdMs = DEFAULT_STUCK_THRESHOLD_MS }) {
  if (!waiting || lastProgressAt == null) return { stuck: false, seconds: 0, minutes: 0 };
  const elapsedMs = Math.max(0, now - lastProgressAt);
  return {
    stuck: elapsedMs >= thresholdMs,
    seconds: Math.floor(elapsedMs / 1000),
    minutes: Math.floor(elapsedMs / 60_000),
  };
}
