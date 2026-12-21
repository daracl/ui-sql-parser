import type { SqlDialect, StatementRange, Token } from '@t/index';
import { tokenize } from '@/lexer/Lexer';

interface Segment {
  /** 앞 구분자 바로 다음(공백 포함) */
  start: number;
  /** 구분자 바로 앞(공백 포함) */
  end: number;
}

/** 줄에 혼자 있는 토큰인지(GO, /) */
function aloneOnLine(sql: string, token: Token): boolean {
  const lineStart = sql.lastIndexOf('\n', token.start - 1) + 1;
  let lineEnd = sql.indexOf('\n', token.end);
  if (lineEnd < 0) lineEnd = sql.length;
  return sql.slice(lineStart, token.start).trim() === '' && sql.slice(token.end, lineEnd).trim() === '';
}

function segments(sql: string, dialect: SqlDialect): Segment[] {
  const list: Segment[] = [];
  let start = 0;
  tokenize(sql, dialect).forEach((token) => {
    const separator = (token.type === 'punct' && token.text === ';')
      || (dialect.has('goSeparator') && token.type === 'word' && token.upper === 'GO' && aloneOnLine(sql, token))
      || (dialect.has('slashSeparator') && token.type === 'operator' && token.text === '/' && aloneOnLine(sql, token));
    if (!separator) return;
    list.push({ start, end: token.start });
    start = token.end;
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
