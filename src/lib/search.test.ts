import { describe, expect, it } from 'vitest';
import { nodeMatchesQuery, textMatchesQuery } from './search';

describe('search', () => {
  it('matches text case-insensitively and ignores surrounding spaces', () => {
    expect(textMatchesQuery('Invoice 2024', '  invoice ')).toBe(true);
    expect(textMatchesQuery('Invoice 2024', 'receipt')).toBe(false);
  });

  it('matches a node by name or description', () => {
    const node = {
      name: 'design.png',
      description: '首页视觉稿',
      content: '',
    };
    expect(nodeMatchesQuery(node, 'DESIGN')).toBe(true);
    expect(nodeMatchesQuery(node, '视觉')).toBe(true);
    expect(nodeMatchesQuery(node, 'missing')).toBe(false);
  });

  it('matches text-node content', () => {
    const node = { name: '会议纪要', description: '', content: '讨论事项与结论' };
    expect(nodeMatchesQuery(node, '讨论')).toBe(true);
    expect(nodeMatchesQuery(node, '纪要')).toBe(true);
  });

  it('never matches an empty query', () => {
    expect(
      nodeMatchesQuery({ name: 'a.png', description: '', content: '' }, '   '),
    ).toBe(false);
  });
});
