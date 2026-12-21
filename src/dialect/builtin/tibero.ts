import { defineDialect } from '../registry';

export const tibero = defineDialect({
  id: 'tibero',
  name: 'Tibero',
  // Tibero 는 Oracle 호환 문법에 LIMIT [m,] n 을 더 쓴다
  extends: 'oracle',
  features: { limitOffset: true, limitComma: true },
  reserved: ['LIMIT'],
});
