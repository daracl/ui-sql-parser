import { defineDialect } from '../registry';

export const mysql = defineDialect({
  id: 'mysql',
  name: 'MySQL',
  // standard 를 물려받되 없는 기능은 끈다
  extends: 'standard',
  features: {
    // standard 의 [1, 2] / {1, 2} 값 문법 중 이 DB 에 없는 것은 끈다
    arraySyntax: false,
    collectionLiteral: false,
    merge: false,
    fetchFirst: false,
    offsetRows: false,
    backtickIdentifier: true,
    doubleQuoteString: true,
    backslashEscape: true,
    hashComment: true,
    atVariable: true,
    limitComma: true,
    onDuplicateKey: true,
    replaceInto: true,
    insertSet: true,
    regexpOperator: true,
    logicalSymbols: true,
    indexHint: true,
    dmlLimit: true,
    dmlJoin: true,
    straightJoin: true,
    useStatement: true,
    showStatement: true,
  },
  // USE / FORCE / IGNORE INDEX, LOCK IN SHARE MODE 의 앞 낱말을 별칭으로 읽지 않는다
  reserved: ['DIV', 'XOR', 'REGEXP', 'RLIKE', 'STRAIGHT_JOIN', 'USE', 'FORCE', 'IGNORE', 'LOCK'],
  // MySQL 은 FULL OUTER JOIN 이 없어 full 을 이름으로 쓸 수 있다
  nonReserved: ['FULL'],
  functions: ['IFNULL', 'IF', 'NOW', 'CURDATE', 'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'DATEDIFF', 'GROUP_CONCAT', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'CHAR_LENGTH', 'FIND_IN_SET', 'LAST_INSERT_ID', 'JSON_EXTRACT'],
  dataTypes: ['TINYINT', 'MEDIUMINT', 'DATETIME', 'TEXT', 'LONGTEXT', 'BLOB', 'JSON', 'ENUM'],
  startKeywords: ['REPLACE INTO', 'SHOW', 'USE', 'DESCRIBE', 'EXPLAIN'],
});
