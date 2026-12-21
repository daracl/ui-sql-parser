import type { SqlDialect, StatementRange, Token } from '@t/index';
import { tokenize } from '@/lexer/Lexer';

interface Segment {
  /** 앞 구분자 바로 다음(공백 포함) */
  start: number;
  /** 구분자 바로 앞(공백 포함) */
  end: number;
}

/**
 * 줄에 혼자 있는 구분자(GO, /)면 구분자가 끝나는 위치, 아니면 -1.
 * count 면 뒤에 반복 횟수가 와도 된다(GO 3): 그 줄 끝까지가 구분자다.
 */
function separatorEnd(sql: string, token: Token, count: boolean): number {
  const lineStart = sql.lastIndexOf('\n', token.start - 1) + 1;
  let lineEnd = sql.indexOf('\n', token.end);
  if (lineEnd < 0) lineEnd = sql.length;
  if (sql.slice(lineStart, token.start).trim() !== '') return -1;
  const rest = sql.slice(token.end, lineEnd).trim();
  if (rest === '') return token.end;
  return count && /^\d+$/.test(rest) ? lineEnd : -1;
}

function separatorOf(sql: string, token: Token, dialect: SqlDialect): number {
  if (token.type === 'punct' && token.text === ';') return token.end;
  if (dialect.has('goSeparator') && token.type === 'word' && token.upper === 'GO') return separatorEnd(sql, token, true);
  if (dialect.has('slashSeparator') && token.type === 'operator' && token.text === '/') return separatorEnd(sql, token, false);
  return -1;
}

function segments(sql: string, dialect: SqlDialect): Segment[] {
  const list: Segment[] = [];
  let start = 0;
  tokenize(sql, dialect).forEach((token) => {
    // GO 3 의 3 처럼 구분자에 딸린 토큰
    if (token.start < start) return;
    const end = separatorOf(sql, token, dialect);
    if (end < 0) return;
    list.push({ start, end: token.start });
    start = end;
  });
  list.push({ start, end: sql.length });
  return list;
}

/**
 * SQL 을 문장으로 나눈다(; 와 방언의 GO / 줄의 /). 문자열 / 주석 안의 구분자는 보지 않는다.
 * BEGIN … END 블록 안의 ; 는 구분하지 않는다(블록도 나뉜다).
 */
export function splitStatements(sql: string, dialect: SqlDialect): StatementRange[] {
  return segments(sql, dialect)
    .map((segment) => {
      const raw = sql.slice(segment.start, segment.end);
      const text = raw.trim();
      const start = segment.start + (raw.length - raw.trimStart().length);
      return { text, start, end: start + text.length };
    })
    .filter((item) => item.text !== '');
}

/** offset(커서)이 있는 문장. 앞뒤 공백을 포함한 구간이다 */
export function statementAt(sql: string, offset: number, dialect: SqlDialect): StatementRange {
  const list = segments(sql, dialect);
  const found = list.find((segment) => offset >= segment.start && offset <= segment.end) ?? list[list.length - 1]!;
  return { text: sql.slice(found.start, found.end), start: found.start, end: found.end };
}
