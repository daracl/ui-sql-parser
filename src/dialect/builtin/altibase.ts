import { defineDialect } from '../registry';

export const altibase = defineDialect({
  id: 'altibase',
  name: 'Altibase',
  // Altibase 는 Oracle 호환 문법에 LIMIT [m,] n 을 더 쓴다
  extends: 'oracle',
  features: { limitOffset: true, limitComma: true, qQuoteString: false },
  reserved: ['LIMIT'],
  // 값 앞에 타입 이름을 붙여 쓴다: BYTE'0102', VARBIT'1010'
  dataTypes: ['BYTE', 'VARBYTE', 'NIBBLE', 'BIT', 'VARBIT', 'GEOMETRY', 'NCHAR', 'NVARCHAR'],
});
