import { defineDialect } from '../registry';

export const derby = defineDialect({
  id: 'derby',
  name: 'Apache Derby',
  extends: 'standard',
  aliases: ['javadb', 'apachederby'],
  features: {
    // 행 수 제한은 OFFSET n ROWS / FETCH FIRST 만 있다. [1, 2] / {1, 2} 값도 없다
    limitOffset: false,
    arraySyntax: false,
    collectionLiteral: false,
  },
  nonReserved: ['LIMIT'],
  functions: ['LCASE', 'UCASE', 'LOCATE', 'SUBSTR', 'LENGTH', 'MOD', 'SQRT', 'CURRENT_DATE', 'CURRENT_TIME', 'CURRENT_TIMESTAMP', 'XMLPARSE', 'XMLSERIALIZE'],
  dataTypes: ['CLOB', 'BLOB', 'REAL', 'XML'],
  startKeywords: ['CALL', 'VALUES'],
});
