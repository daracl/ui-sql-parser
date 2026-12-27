import { defineDialect } from '../registry';

/*
 * ClickHouse 의 함수 / 자료형 이름은 대소문자를 구분한다(toInt32, String). 방언의 함수 · 자료형 목록은 대문자로 보관하므로
 * 대소문자를 가리지 않는 이름만 넣었다.
 */
export const clickhouse = defineDialect({
  id: 'clickhouse',
  name: 'ClickHouse',
  // standard 를 물려받되 없는 기능은 끈다. [1, 2] 배열과 {'k': v} 맵 값은 standard 것을 그대로 쓴다
  extends: 'standard',
  aliases: ['ch'],
  features: {
    merge: false,
    backtickIdentifier: true,
    backslashEscape: true,
    limitComma: true,
    doubleColonCast: true,
    ilike: true,
    useStatement: true,
    showStatement: true,
  },
  reserved: ['ILIKE'],
  functions: ['NOW', 'TODAY', 'YESTERDAY', 'IF', 'IFNULL', 'DATE_ADD', 'DATE_SUB', 'DATE_DIFF', 'DATE_TRUNC', 'CONCAT', 'SUBSTRING', 'REPLACE', 'GREATEST', 'LEAST'],
  dataTypes: ['TEXT', 'BOOL', 'TINYINT', 'BLOB'],
  startKeywords: ['SHOW', 'USE', 'DESCRIBE', 'EXPLAIN', 'OPTIMIZE TABLE'],
});
