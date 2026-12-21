import type { SqlDialect, Token, TokenType } from '@t/index';

/** 낱말에 쓸 수 있는 글자(영문, 숫자, _, $, #, 그리고 한글 등) */
const WORD = /[\w$#\u0080-\uFFFF]/;
const WORD_START = /[A-Z_\u0080-\uFFFF]/i;
const DIGIT = /\d/;
/** 긴 것부터 맞춘다 */
const OPERATORS = ['<=>', '->>', '#>>', '!~*', '!=', '<>', '<=', '>=', '^=', '~=', '!<', '!>', '||', '&&', '::', ':=', '->', '=>', '#>', '~*', '!~', '@>', '<@', '@@', '+=', '-=', '*=', '/=', '(+)'];
/** q'[text]' 의 여는 글자와 닫는 글자 */
const Q_CLOSE: Record<string, string> = { '[': ']', '(': ')', '{': '}', '<': '>' };

/**
 * SQL 을 토큰으로 나눈다. 틀린 SQL 에서도 멈추지 않는다(닫히지 않은 문자열 / 주석은 끝까지를 한 토큰으로 본다).
 * 주석도 토큰으로 돌려준다(type: comment).
 */
export function tokenize(sql: string, dialect: SqlDialect): Token[] {
  const tokens: Token[] = [];
  const length = sql.length;
  let i = 0;

  const push = (type: TokenType, start: number, end: number, unterminated = false) => {
    const text = sql.slice(start, end);
    const token: Token = { type, text, upper: type === 'word' ? text.toUpperCase() : text, start, end };
    if (unterminated) token.unterminated = true;
    tokens.push(token);
  };

  /** start 의 여는 글자 다음부터 close 까지 읽는다. 같은 글자를 두 번 쓰면 이스케이프. 끝 위치(없으면 -1) */
  const closeAt = (from: number, close: string, backslash: boolean): number => {
    let p = from;
    while (p < length) {
      const ch = sql[p]!;
      if (backslash && ch === '\\') p += 2;
      else if (ch === close) {
        if (sql[p + 1] === close) p += 2;
        else return p + 1;
      } else p += 1;
    }
    return -1;
  };

  const quoted = (type: TokenType, start: number, from: number, close: string, backslash = false) => {
    const end = closeAt(from, close, backslash);
    push(type, start, end < 0 ? length : end, end < 0);
    i = end < 0 ? length : end;
  };

  /** q'[text]' : quote 는 여는 ' 의 위치 */
  const qQuote = (start: number, quote: number) => {
    const open = sql[quote + 1]!;
    const close = Q_CLOSE[open] ?? open;
    const end = sql.indexOf(`${close}'`, quote + 2);
    push('string', start, end < 0 ? length : end + 2, end < 0);
    i = end < 0 ? length : end + 2;
  };

  /** 블록 주석의 끝(*\/ 다음). 없으면 -1 */
  const commentEnd = (from: number): number => {
    if (!dialect.has('nestedComment')) {
      const end = sql.indexOf('*/', from);
      return end < 0 ? -1 : end + 2;
    }
    let depth = 1;
    let p = from;
    while (p < length) {
      if (sql.startsWith('/*', p)) {
        depth += 1;
        p += 2;
      } else if (sql.startsWith('*/', p)) {
        depth -= 1;
        p += 2;
        if (depth === 0) return p;
      } else p += 1;
    }
    return -1;
  };

  while (i < length) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    // 주석
    if ((ch === '-' && next === '-') || (ch === '#' && dialect.has('hashComment') && next !== '{') || (ch === '/' && next === '/' && dialect.has('doubleSlashComment'))) {
      let end = sql.indexOf('\n', i);
      if (end < 0) end = length;
      push('comment', i, end);
      i = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = commentEnd(i + 2);
      push('comment', i, end < 0 ? length : end, end < 0);
      i = end < 0 ? length : end;
      continue;
    }
    // 문자열
    if (ch === '\'') {
      quoted('string', i, i + 1, '\'', dialect.has('backslashEscape'));
      continue;
    }
    // N'text', E'text', q'[text]', nq'[text]'
    if (next === '\'' && /[NEBXQ]/i.test(ch)) {
      if (/q/i.test(ch) && dialect.has('qQuoteString') && i + 2 < length) qQuote(i, i + 1);
      else quoted('string', i, i + 2, '\'', /e/i.test(ch) || dialect.has('backslashEscape'));
      continue;
    }
    if (/n/i.test(ch) && next !== undefined && /q/i.test(next) && sql[i + 2] === '\'' && dialect.has('qQuoteString') && i + 3 < length) {
      qQuote(i, i + 2);
      continue;
    }
    if (ch === '$' && dialect.has('dollarQuotedString')) {
      const tag = /^\$[A-Z_]*\$/i.exec(sql.slice(i, i + 64));
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        push('string', i, end < 0 ? length : end + tag[0].length, end < 0);
        i = end < 0 ? length : end + tag[0].length;
        continue;
      }
    }
    // 인용 식별자
    if (ch === '"') {
      quoted(dialect.has('doubleQuoteString') ? 'string' : 'quoted', i, i + 1, '"', dialect.has('doubleQuoteString') && dialect.has('backslashEscape'));
      continue;
    }
    if (ch === '`' && dialect.has('backtickIdentifier')) {
      quoted('quoted', i, i + 1, '`');
      continue;
    }
    if (ch === '[' && dialect.has('bracketIdentifier')) {
      quoted('quoted', i, i + 1, ']');
      continue;
    }
    // 파라미터: #{name} ${name} :name ? $1 @name
    if ((ch === '#' || ch === '$') && next === '{') {
      const end = sql.indexOf('}', i + 2);
      push('param', i, end < 0 ? length : end + 1, end < 0);
      i = end < 0 ? length : end + 1;
      continue;
    }
    if (ch === '?') {
      push('param', i, i + 1);
      i += 1;
      continue;
    }
    // :name, :1(위치 바인드)
    if ((ch === ':' && next !== undefined && (WORD_START.test(next) || DIGIT.test(next)) && sql[i - 1] !== ':') || (ch === '@' && dialect.has('atVariable')) || (ch === '$' && next !== undefined && DIGIT.test(next))) {
      let end = i + 1;
      while (end < length && (WORD.test(sql[end]!) || (ch === '@' && sql[end] === '@'))) end += 1;
      push('param', i, end);
      i = end;
      continue;
    }
    // 숫자
    if (DIGIT.test(ch) || (ch === '.' && next !== undefined && DIGIT.test(next))) {
      // 0x1F, 0b101, 1, 1.5, 1., .5, 1e3
      const match = /^(?:0x[\da-f]+|0b[01]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i.exec(sql.slice(i, i + 64));
      const end = i + (match ? match[0].length : 1);
      push('number', i, end);
      i = end;
      continue;
    }
    // ? / ?| / ?& 연산자(JSON)
    if (ch === '?' && (next === '|' || next === '&') && dialect.has('questionOperator')) {
      push('operator', i, i + 2);
      i += 2;
      continue;
    }
    // 낱말. #tmp / ##global 임시 테이블 이름, $action 같은 의사 컬럼
    if (WORD_START.test(ch) || (ch === '#' && next !== undefined && WORD.test(next) && dialect.has('hashIdentifier')) || (ch === '$' && next !== undefined && WORD_START.test(next))) {
      let end = i + 1;
      while (end < length && WORD.test(sql[end]!)) end += 1;
      // _utf8mb4'text' : 문자 집합을 앞에 붙인 문자열
      if (ch === '_' && sql[end] === '\'') {
        quoted('string', i, end + 1, '\'', dialect.has('backslashEscape'));
        continue;
      }
      push('word', i, end);
      i = end;
      continue;
    }
    if (ch === '(' || ch === ')' || ch === ',' || ch === ';' || ch === '.') {
      // (+) 는 Oracle 의 바깥 조인 표시
      if (ch === '(' && sql.startsWith('(+)', i)) {
        push('operator', i, i + 3);
        i += 3;
      } else {
        push('punct', i, i + 1);
        i += 1;
      }
      continue;
    }
    const operator = OPERATORS.find((item) => sql.startsWith(item, i));
    const end = i + (operator ? operator.length : 1);
    push('operator', i, end);
    i = end;
  }
  return tokens;
}

/** 인용 식별자의 따옴표를 뗀다 */
export function unquote(text: string): string {
  if (text.length < 2) return text;
  const open = text[0]!;
  if (open === '"' || open === '`') return text.slice(1, text.endsWith(open) ? -1 : undefined).split(open + open).join(open);
  if (open === '[') return text.slice(1, text.endsWith(']') ? -1 : undefined).split(']]').join(']');
  return text;
}
