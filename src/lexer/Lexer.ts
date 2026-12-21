import type { SqlDialect, Token, TokenType } from '@t/index';

/** 낱말에 쓸 수 있는 글자(영문, 숫자, _, $, #, 그리고 한글 등) */
const WORD = /[\w$#\u0080-\uFFFF]/;
const WORD_START = /[A-Z_\u0080-\uFFFF]/i;
const DIGIT = /\d/;
/** 긴 것부터 맞춘다 */
const OPERATORS = ['<=>', '->>', '!=', '<>', '<=', '>=', '||', '::', ':=', '->', '=>', '+=', '-=', '*=', '/=', '(+)'];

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

  while (i < length) {
    const ch = sql[i]!;
    const next = sql[i + 1];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    // 주석
    if ((ch === '-' && next === '-') || (ch === '#' && dialect.has('hashComment') && next !== '{')) {
      let end = sql.indexOf('\n', i);
      if (end < 0) end = length;
      push('comment', i, end);
      i = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      push('comment', i, end < 0 ? length : end + 2, end < 0);
      i = end < 0 ? length : end + 2;
      continue;
    }
    // 문자열
    if (ch === '\'') {
      quoted('string', i, i + 1, '\'', dialect.has('backslashEscape'));
      continue;
    }
    // N'text', E'text', q'[text]'
    if (next === '\'' && /[NEBXQ]/i.test(ch)) {
      if (/q/i.test(ch) && dialect.has('qQuoteString') && i + 2 < length) {
        const open = sql[i + 2]!;
        const close = ({ '[': ']', '(': ')', '{': '}', '<': '>' } as Record<string, string>)[open] ?? open;
        const end = sql.indexOf(`${close}'`, i + 3);
        push('string', i, end < 0 ? length : end + 2, end < 0);
        i = end < 0 ? length : end + 2;
      } else quoted('string', i, i + 2, '\'', /e/i.test(ch) || dialect.has('backslashEscape'));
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
    if ((ch === ':' && next !== undefined && WORD_START.test(next) && sql[i - 1] !== ':') || (ch === '@' && dialect.has('atVariable')) || (ch === '$' && next !== undefined && DIGIT.test(next))) {
      let end = i + 1;
      while (end < length && (WORD.test(sql[end]!) || (ch === '@' && sql[end] === '@'))) end += 1;
      push('param', i, end);
      i = end;
      continue;
    }
    // 숫자
    if (DIGIT.test(ch) || (ch === '.' && next !== undefined && DIGIT.test(next))) {
      const match = /^(?:0x[\da-f]+|\d*\.?\d+(?:e[+-]?\d+)?)/i.exec(sql.slice(i, i + 64));
      const end = i + (match ? match[0].length : 1);
      push('number', i, end);
      i = end;
      continue;
    }
    // 낱말
    if (WORD_START.test(ch)) {
      let end = i + 1;
      while (end < length && WORD.test(sql[end]!)) end += 1;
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
