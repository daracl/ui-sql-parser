import { defineDialect } from '../registry';

export const firebird = defineDialect({
  id: 'firebird',
  name: 'Firebird',
  extends: 'standard',
  aliases: ['firebirdsql', 'fb'],
  features: {
    // 행 수 제한은 OFFSET n ROWS / FETCH FIRST(와 FIRST n SKIP m, ROWS n)다. [1, 2] / {1, 2} 값은 없다
    limitOffset: false,
    arraySyntax: false,
    collectionLiteral: false,
    returning: true,
  },
  nonReserved: ['LIMIT'],
  functions: ['IIF', 'DECODE', 'DATEADD', 'DATEDIFF', 'CHAR_LENGTH', 'LPAD', 'RPAD', 'LIST', 'GEN_ID', 'GEN_UUID', 'UUID_TO_CHAR', 'CHAR_TO_UUID', 'TRUNC', 'HASH', 'REVERSE', 'BIN_AND', 'BIN_OR'],
  dataTypes: ['BLOB', 'INT128', 'DECFLOAT', 'BINARY', 'VARBINARY', 'NCHAR'],
  startKeywords: ['EXECUTE BLOCK', 'EXECUTE PROCEDURE', 'RECREATE TABLE'],
});
