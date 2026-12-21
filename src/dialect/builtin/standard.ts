import { defineDialect } from '../registry';

/** ANSI SQL 에 가까운 기본값. 다른 방언이 물려받는다 */
export const standard = defineDialect({
  id: 'standard',
  name: 'Standard SQL',
  aliases: ['sql', 'ansi', 'generic'],
  features: { merge: true, fetchFirst: true, limitOffset: true, offsetRows: true },
});
