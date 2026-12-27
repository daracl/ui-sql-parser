import { defineDialect } from '../registry';

export const oracle = defineDialect({
  id: 'oracle',
  name: 'Oracle',
  extends: 'standard',
  features: {
    // standard 의 [1, 2] / {1, 2} 값 문법 중 이 DB 에 없는 것은 끈다
    arraySyntax: false,
    collectionLiteral: false,
    limitOffset: false,
    qQuoteString: true,
    slashSeparator: true,
    returning: true,
    connectBy: true,
    minus: true,
    apply: true,
    lateral: true,
  },
  reserved: ['MINUS', 'CONNECT', 'START', 'PRIOR'],
  nonReserved: ['LIMIT', 'OFFSET', 'RETURNING'],
  functions: ['NVL', 'NVL2', 'DECODE', 'TO_CHAR', 'TO_DATE', 'TO_NUMBER', 'TO_TIMESTAMP', 'SYSDATE', 'SYSTIMESTAMP', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'TRUNC', 'ADD_MONTHS', 'MONTHS_BETWEEN', 'LAST_DAY', 'LISTAGG', 'ROWNUM', 'REGEXP_LIKE', 'REGEXP_REPLACE', 'REGEXP_SUBSTR'],
  dataTypes: ['NUMBER', 'VARCHAR2', 'NVARCHAR2', 'CLOB', 'BLOB', 'RAW'],
});
