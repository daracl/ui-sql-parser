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

/** 절차형 블록(BEGIN … END)을 한 문장으로 읽는 방언. DB2 SQL PL 은 본문 안의 문장이 ; 로 끝난다 */
function hasProcedureBlock(dialect: SqlDialect): boolean {
  return dialect.id === 'db2';
}

/** END 다음에 오면 블록이 아니라 제어문의 끝이다(END IF, END WHILE …) */
const CONTROL_END = new Set(['IF', 'WHILE', 'LOOP', 'FOR', 'REPEAT']);
/** 블록 본문을 가질 수 있는 객체 */
const PROGRAM_OBJECT = new Set(['PROCEDURE', 'FUNCTION', 'TRIGGER']);

/**
 * 문장 안의 블록 깊이를 센다. CREATE PROCEDURE / FUNCTION / TRIGGER 문장이나 BEGIN 으로 시작하는 문장에서만 센다
 * (그 밖의 문장의 CASE … END 는 ; 를 품지 않아 셀 필요가 없다).
 */
class BlockDepth {
  /** 지금 문장에서 본 단어 수(선두 판별용) */
  private words = 0;
  private program = false;
  private depth = 0;

  reset(): void {
    this.words = 0;
    this.program = false;
    this.depth = 0;
  }

  get inside(): boolean {
    return this.depth > 0;
  }

  read(token: Token, next: Token | undefined): void {
    if (token.type !== 'word') return;
    const word = token.upper;
    this.words++;
    if (this.words === 1) {
      // BEGIN 으로 시작하는 복합문(BEGIN WORK / TRANSACTION 과 BEGIN; 은 트랜잭션 시작)
      const after = next?.type === 'word' ? next.upper : '';
      const transaction = after === 'WORK' || after === 'TRANSACTION' || (next?.type === 'punct' && next.text === ';') || !next;
      if (word === 'BEGIN' && !transaction) {
        this.program = true;
        this.depth = 1;
      } else if (word !== 'CREATE') {
        this.words = 99;
      }
      return;
    }
    if (!this.program) {
      // CREATE [OR REPLACE] PROCEDURE … : 머리 몇 단어 안에 객체 종류가 온다
      if (this.words <= 4 && PROGRAM_OBJECT.has(word)) this.program = true;
      return;
    }
    if (word === 'BEGIN') this.depth++;
    else if (word === 'CASE' && this.depth > 0) this.depth++;
    else if (word === 'END' && this.depth > 0 && !(next?.type === 'word' && CONTROL_END.has(next.upper))) this.depth--;
  }
}

function segments(sql: string, dialect: SqlDialect): Segment[] {
  const list: Segment[] = [];
  let start = 0;
  const block = hasProcedureBlock(dialect) ? new BlockDepth() : null;
  const tokens = tokenize(sql, dialect);
  tokens.forEach((token, index) => {
    // GO 3 의 3 처럼 구분자에 딸린 토큰
    if (token.start < start) return;
    const end = separatorOf(sql, token, dialect);
    if (end < 0) {
      block?.read(token, tokens[index + 1]);
      return;
    }
    // 블록 안의 ; 는 문장을 나누지 않는다
    if (block?.inside && token.text === ';') return;
    list.push({ start, end: token.start });
    start = end;
    block?.reset();
  });
  list.push({ start, end: sql.length });
  return list;
}

/**
 * SQL 을 문장으로 나눈다(; 와 방언의 GO / 줄의 /). 문자열 / 주석 안의 구분자는 보지 않는다.
 * BEGIN … END 블록 안의 ; 는 구분하지 않아 블록도 나뉜다. DB2 만 절차형 객체(프로시저 · 함수 · 트리거)와 BEGIN 복합문을 한 문장으로 읽는다.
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
