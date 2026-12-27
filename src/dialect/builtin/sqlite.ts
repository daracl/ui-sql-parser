import { defineDialect } from '../registry';

export const sqlite = defineDialect({
  id: 'sqlite',
  name: 'SQLite',
  // standard 를 물려받되 없는 기능은 끈다
  extends: 'standard',
  aliases: ['sqlite3'],
  features: {
    merge: false,
    fetchFirst: false,
    offsetRows: false,
    arraySyntax: false,
    collectionLiteral: false,
    backtickIdentifier: true,
    bracketIdentifier: true,
    atVariable: true,
    limitComma: true,
    returning: true,
    onConflict: true,
    replaceInto: true,
    regexpOperator: true,
    dmlFrom: true,
  },
  functions: ['IFNULL', 'IIF', 'PRINTF', 'FORMAT', 'DATETIME', 'JULIANDAY', 'STRFTIME', 'UNIXEPOCH', 'SUBSTR', 'INSTR', 'HEX', 'QUOTE', 'RANDOM', 'TYPEOF', 'TOTAL', 'GROUP_CONCAT', 'JSON_EXTRACT', 'JSON_OBJECT', 'JSON_ARRAY', 'LAST_INSERT_ROWID', 'CHANGES'],
  dataTypes: ['TEXT', 'REAL', 'BLOB'],
  startKeywords: ['REPLACE INTO', 'PRAGMA', 'VACUUM', 'EXPLAIN'],
});
