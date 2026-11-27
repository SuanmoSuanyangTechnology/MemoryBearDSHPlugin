export const bears = [
  {
    id: 'memorybear-lead', name: '总管熊', emoji: '👑',
    description: '分派工作，汇总关键结论。', image: '/assets/bear-lead.png',
  },
  {
    id: 'memorybear-kb', name: '知识库熊', emoji: '📚',
    description: '检查知识库、文档和问答效果。', image: '/assets/bear-kb.png',
  },
  {
    id: 'memorybear-memory', name: '记忆熊', emoji: '🧠',
    description: '梳理用户画像和记忆质量。', image: '/assets/bear-memory.png',
  },
  {
    id: 'memorybear-config', name: '配置熊', emoji: '⚙️',
    description: '检查和调整记忆与行业配置。', image: '/assets/bear-config.png',
  },
  {
    id: 'memorybear-demo', name: '演示熊', emoji: '🎤',
    description: '准备演示数据和讲解脚本。', image: '/assets/bear-demo.png',
  },
  {
    id: 'memorybear-delivery-ops', name: '交付熊', emoji: '📋',
    description: '巡检空间，整理运营与交付报告。', image: '/assets/bear-delivery.png',
  },
];

export function getBear(presetId) {
  return bears.find((bear) => bear.id === presetId);
}
