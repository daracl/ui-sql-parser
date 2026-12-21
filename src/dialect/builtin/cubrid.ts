import { defineDialect } from '../registry';

export const cubrid = defineDialect({
  id: 'cubrid',
  name: 'CUBRID',
  extends: 'standard',
  features: {
    backtickIdentifier: true,
    bracketIdentifier: true,
    doubleSlashComment: true,
    limitComma: true,
    onDuplicateKey: true,
    replaceInto: true,
    insertSet: true,
    connectBy: true,
    collectionLiteral: true,
    indexHint: true,
    dmlLimit: true,
    showStatement: true,
  },
  // DIFFERENCE / INTERSECTION 은 집합 연산(EXCEPT / INTERSECT)이다
  reserved: ['CONNECT', 'START', 'PRIOR', 'DIFFERENCE', 'INTERSECTION', 'USE', 'FORCE', 'IGNORE'],
  functions: ['NVL', 'NVL2', 'DECODE', 'IFNULL', 'IF', 'TO_CHAR', 'TO_DATE', 'TO_NUMBER', 'SYSDATE', 'SYSDATETIME', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'GROUP_CONCAT', 'DATE_FORMAT', 'ADD_MONTHS', 'ROWNUM'],
  dataTypes: ['STRING', 'DATETIME', 'CLOB', 'BLOB', 'BIT'],
  startKeywords: ['REPLACE INTO', 'SHOW'],
});
