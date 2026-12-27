import { defineDialect } from '../registry';

export const hsqldb = defineDialect({
  id: 'hsqldb',
  name: 'HSQLDB',
  extends: 'standard',
  aliases: ['hsql', 'hypersonic', 'hypersonicsql'],
  features: {
    // ARRAY[…] 는 있고 {…} 값은 없다
    collectionLiteral: false,
    top: true,
  },
  reserved: ['TOP'],
  functions: ['IFNULL', 'NVL', 'NVL2', 'DECODE', 'CURDATE', 'CURTIME', 'NOW', 'DATEADD', 'DATEDIFF', 'TO_CHAR', 'TO_DATE', 'TO_TIMESTAMP', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'GROUP_CONCAT', 'ARRAY_AGG', 'UUID', 'REGEXP_MATCHES', 'REGEXP_REPLACE'],
  dataTypes: ['TINYINT', 'REAL', 'LONGVARCHAR', 'CLOB', 'BLOB', 'BINARY', 'VARBINARY', 'LONGVARBINARY', 'BIT', 'UUID', 'INTERVAL'],
  startKeywords: ['CALL', 'VALUES'],
});
