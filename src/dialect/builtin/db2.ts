import { defineDialect } from '../registry';

export const db2 = defineDialect({
  id: 'db2',
  name: 'DB2',
  extends: 'standard',
  aliases: ['db2luw', 'ibmdb2'],
  features: {
    // ARRAY[…] 는 있고 {…} 값은 없다
    collectionLiteral: false,
    lateral: true,
  },
  functions: ['VALUE', 'NVL', 'DECODE', 'TO_CHAR', 'TO_DATE', 'VARCHAR_FORMAT', 'TIMESTAMP_FORMAT', 'LISTAGG', 'SUBSTR', 'LOCATE', 'POSSTR', 'LCASE', 'UCASE', 'STRIP', 'DIGITS', 'HEX', 'DAYS', 'DAYOFWEEK', 'MONTHS_BETWEEN', 'XMLPARSE', 'XMLSERIALIZE'],
  dataTypes: ['CLOB', 'BLOB', 'DBCLOB', 'GRAPHIC', 'VARGRAPHIC', 'DECFLOAT', 'REAL', 'XML'],
  startKeywords: ['CALL', 'VALUES'],
});
