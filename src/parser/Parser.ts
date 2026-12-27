import type { CteRef, GrammarApi, NameExpectation, NameKind, SqlDialect, TableRef, Token } from '@t/index';
import { unquote } from '@/lexer/Lexer';

/** 쿼리 블록 하나의 이름 범위 */
export interface Scope {
  tables: TableRef[];
  ctes: CteRef[];
  parent?: Scope;
}

/** 커서 자리에서 꼭 필요한 것을 만나 더 읽을 수 없다(정상 종료) */
class CaretStop extends Error {}

/** 문법에 맞지 않는다 */
export class SqlSyntaxError extends Error {
  constructor(message: string, readonly offset: number) {
    super(message);
  }
}

/** 문법을 모르는 구간에서 커서를 만났다 → 토큰만 보고 어림한다 */
class UnknownRegion extends Error {}

const CARET = '\u0000CARET';
const END = '\u0000END';

const COMPARE = new Set(['=', '<>', '!=', '<', '>', '<=', '>=', '<=>', '^=', '~=', '!<', '!>', '==']);
const ARITHMETIC = new Set(['+', '-', '*', '/', '%', '||', '&&', '&', '|', '^', '<<', '>>', '->', '->>', '#>', '#>>', '~', '~*', '!~', '!~*', '@>', '<@', '@@', '?|', '?&', ':=']);
/** ; 없이 이어 쓴 다음 문의 첫 낱말 */
const STATEMENT_START = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'WITH', 'CREATE', 'DROP', 'ALTER', 'TRUNCATE']);
const INTERVAL_UNIT = /^(?:YEAR|MONTH|DAY|HOUR|MINUTE|SECOND|WEEK|QUARTER)S?$/;
/** CREATE TABLE ( 안에서 컬럼이 아니라 제약 / 인덱스를 시작하는 낱말 */
const TABLE_CONSTRAINT_WORDS = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'EXCLUDE', 'LIKE', 'INDEX', 'KEY', 'FULLTEXT', 'SPATIAL', 'PERIOD']);
/** CREATE TABLE 이름 뒤에 괄호 없이 올 수 있는 낱말(LIKE t, PARTITION OF t, OF 타입, CLONE t) */
const TABLE_SOURCE_WORDS = new Set(['LIKE', 'PARTITION', 'OF', 'CLONE']);
/** { 앞에 붙는 컬렉션 종류(CUBRID) */
const COLLECTION_WORDS = new Set(['SET', 'MULTISET', 'LIST', 'SEQUENCE']);
/** 이름 '문자열' 로 쓰는 타입 리터럴의 이름(방언의 자료형 이름에 더해 본다): UUID '…', TIMESTAMPTZ '…', BX'CAFE' */
const TYPED_LITERALS = new Set(['UUID', 'JSON', 'JSONB', 'INET', 'CIDR', 'BYTEA', 'XML', 'TIMETZ', 'TIMESTAMPTZ', 'TIMESTAMPLTZ', 'DATETIME', 'DATETIMETZ', 'DATETIMELTZ', 'GEOMETRY', 'GEOGRAPHY', 'POINT', 'LINE', 'LSEG', 'BOX', 'PATH', 'POLYGON', 'CIRCLE', 'MACADDR', 'MACADDR8', 'BIT', 'VARBIT', 'MONEY', 'TSVECTOR', 'TSQUERY', 'BX']);
/** 함수 인자 앞에 오는 낱말: xmlparse(document '…') */
const ARGUMENT_PREFIX: Record<string, string[]> = { XMLPARSE: ['DOCUMENT', 'CONTENT'], XMLSERIALIZE: ['DOCUMENT', 'CONTENT'] };
/** 창 정의의 앞 낱말(이것이 아니면 다른 창의 이름이다) */
const WINDOW_SPEC_WORDS = new Set(['PARTITION', 'ORDER', 'ROWS', 'RANGE', 'GROUPS']);
/** 식이 올 자리에서 쓸 수 있는 키워드 */
const OPERAND_KEYWORDS = ['CASE', 'NULL', 'EXISTS', 'NOT', 'CAST'];
const COMPARISON_KEYWORDS = ['IS NULL', 'IS NOT NULL', 'IN', 'NOT IN', 'LIKE', 'NOT LIKE', 'BETWEEN', 'NOT BETWEEN'];
/** 인자 사이에 키워드를 쓰는 함수 */
const ARGUMENT_KEYWORDS: Record<string, string[]> = {
  EXTRACT: ['FROM'],
  TRIM: ['FROM'],
  SUBSTRING: ['FROM', 'FOR'],
  POSITION: ['IN'],
  OVERLAY: ['PLACING', 'FROM', 'FOR'],
  CONVERT: ['USING'],
  GROUP_CONCAT: ['SEPARATOR'],
};
/** 인자 안에 ORDER BY 를 쓰는 집계 함수 */
const ORDERED_AGGREGATES = new Set(['STRING_AGG', 'ARRAY_AGG', 'GROUP_CONCAT', 'JSON_AGG', 'JSONB_AGG', 'XMLAGG', 'JSON_ARRAYAGG']);
const TYPE_SUFFIX = new Set(['PRECISION', 'VARYING', 'UNSIGNED', 'SIGNED', 'ZONE', 'TIME', 'WITH', 'WITHOUT', 'LOCAL']);
const CREATE_MODIFIERS = new Set(['TEMPORARY', 'TEMP', 'GLOBAL', 'LOCAL', 'UNIQUE', 'MATERIALIZED', 'FORCE', 'NO', 'CLUSTERED', 'NONCLUSTERED', 'BITMAP', 'FULLTEXT', 'UNLOGGED', 'EDITIONABLE']);

/** 먼저 보여 줄 키워드(작을수록 위). 없는 것은 5 */
const KEYWORD_PRIORITY: Record<string, number> = {
  FROM: 1,
  INTO: 1,
  SET: 1,
  VALUES: 1,
  ON: 1,
  BY: 1,
  THEN: 1,
  MATCHED: 1,
  USING: 2,
  WHERE: 2,
  ASC: 2,
  DESC: 2,
  'IS NULL': 3,
  'IS NOT NULL': 3,
  IN: 3,
  'NOT IN': 3,
  LIKE: 3,
  'NOT LIKE': 3,
  BETWEEN: 3,
  'NOT BETWEEN': 3,
  AND: 4,
  OR: 4,
  'GROUP BY': 6,
  HAVING: 6,
  'ORDER BY': 7,
  LIMIT: 8,
  OFFSET: 8,
  FETCH: 8,
  UNION: 9,
  INTERSECT: 9,
  EXCEPT: 9,
  MINUS: 9,
  AS: 10,
  OVER: 10,
};

/**
 * 틀린(쓰는 중인) SQL 도 읽는 재귀 하강 파서. AST 는 만들지 않고 아래만 모은다.
 * - 커서 자리에 올 수 있는 키워드 / 이름 종류
 * - 쿼리 블록마다 쓸 수 있는 테이블 / 별칭 / CTE
 *
 * 커서는 토큰 목록 끝의 특별한 토큰이다. 파서가 커서에서 키워드를 찾으면 그 키워드를 후보로 남기고 "없음"으로 답한다.
 * 선택 요소를 차례로 확인하는 구조라 커서 뒤에 올 수 있는 것이 모두 모인다.
 */
export class Parser {
  private pos = 0;
  private scope: Scope = { tables: [], ctes: [] };
  private readonly last: number;
  private readonly keywordSet = new Set<string>();
  private readonly nameList: NameExpectation[] = [];

  /** 커서를 만났는지 */
  reached = false;
  /** 커서를 처음 만났을 때의 범위 */
  caretScope: Scope | undefined;
  /** 맨 바깥 SELECT 가 내보내는 컬럼 이름 */
  output: string[] = [];
  /** 읽은 모든 테이블(문 전체) */
  readonly allTables: TableRef[] = [];
  /** ; 없이 이어 쓴 문이 시작한 자리(토큰 위치, 그때까지 읽은 allTables 개수) */
  readonly splits: { token: number; tables: number }[] = [];

  /**
   * @param tokens 주석을 뺀 토큰(커서가 있으면 커서 앞까지)
   * @param caret 커서 자리 분석이면 true
   */
  constructor(private readonly tokens: Token[], private readonly dialect: SqlDialect, caret: boolean) {
    const at = tokens.length > 0 ? tokens[tokens.length - 1]!.end : 0;
    this.tokens = [...tokens, { type: 'punct', text: '', upper: caret ? CARET : END, start: at, end: at }];
    this.last = this.tokens.length - 1;
  }

  /* ---------- 결과 ---------- */

  get names(): NameExpectation[] {
    return this.nameList;
  }

  get keywords(): string[] {
    const priority = (word: string) => KEYWORD_PRIORITY[word] ?? (word.endsWith('JOIN') || word.endsWith('APPLY') ? 5 : 5.5);
    return [...this.keywordSet].map((word, index) => ({ word, index })).sort((a, b) => priority(a.word) - priority(b.word) || a.index - b.index).map((item) => item.word);
  }

  /**
   * 문 하나를 읽는다. 문법에 맞지 않으면 그 오류를 돌려준다(던지지 않는다).
   * 문이 끝난 자리에 다음 문의 첫 낱말이 오면 ; 없이 이어 쓴 문으로 보고 계속 읽는다(splits).
   */
  run(): SqlSyntaxError | 'unknown' | null {
    try {
      for (;;) {
        this.statement();
        if (this.atCaret() || this.atEnd()) return null;
        if (!this.atStatementStart()) throw this.fail();
        this.splits.push({ token: this.pos, tables: this.allTables.length });
        this.scope = { tables: [], ctes: [] };
      }
    } catch (error) {
      if (error instanceof CaretStop) return null;
      if (error instanceof UnknownRegion) return 'unknown';
      if (error instanceof SqlSyntaxError) return error;
      throw error;
    }
  }

  /* ---------- 토큰 ---------- */

  private peek(ahead = 0): Token {
    return this.tokens[Math.min(this.pos + ahead, this.last)]!;
  }

  private atCaret(): boolean {
    const caret = this.peek().upper === CARET;
    if (caret) this.touch();
    return caret;
  }

  private atEnd(): boolean {
    return this.peek().upper === END;
  }

  /** 다음 문의 첫 낱말인지 */
  private atStatementStart(): boolean {
    const token = this.peek();
    return token.type === 'word' && (STATEMENT_START.has(token.upper) || !!this.dialect.statements[token.upper]);
  }

  private touch() {
    this.reached = true;
    if (!this.caretScope) this.caretScope = this.scope;
  }

  private offer(...words: string[]) {
    this.touch();
    words.forEach((word) => this.keywordSet.add(word));
  }

  private expectName(kind: NameKind, qualifier: string[]) {
    this.touch();
    if (!this.nameList.some((item) => item.kind === kind && item.qualifier.join('.') === qualifier.join('.'))) this.nameList.push({ kind, qualifier: [...qualifier] });
  }

  private fail(what?: string): Error {
    const token = this.peek();
    if (token.upper === CARET) {
      this.touch();
      return new CaretStop();
    }
    return new SqlSyntaxError(`syntax error${what ? `, expect ${what}` : ''}, actual ${token.upper === END ? 'end of statement' : token.text}`, token.start);
  }

  /** 키워드(구)를 읽는다. 커서 자리면 남은 낱말을 후보로 남기고 false */
  private kw(...words: string[]): boolean {
    for (let i = 0; i < words.length; i += 1) {
      const token = this.tokens[Math.min(this.pos + i, this.last)]!;
      if (token.upper === CARET) {
        this.offer(words.slice(i).join(' '));
        return false;
      }
      if (token.type !== 'word' || token.upper !== words[i]) return false;
    }
    this.pos += words.length;
    return true;
  }

  /** 다음이 이 키워드인지(읽지 않는다). 커서 자리면 후보로 남긴다 */
  private at(word: string): boolean {
    const token = this.peek();
    if (token.upper === CARET) {
      this.offer(word);
      return false;
    }
    return token.type === 'word' && token.upper === word;
  }

  /** 다음이 이 낱말인지(읽지 않고 후보로도 남기지 않는다) */
  private is(word: string, ahead = 0): boolean {
    const token = this.peek(ahead);
    return token.type === 'word' && token.upper === word;
  }

  private need(...words: string[]) {
    if (!this.kw(...words)) throw this.fail(words.join(' '));
  }

  private isSym(text: string, ahead = 0): boolean {
    const token = this.peek(ahead);
    return (token.type === 'punct' || token.type === 'operator') && token.text === text;
  }

  private sym(text: string): boolean {
    if (!this.isSym(text)) return false;
    this.pos += 1;
    return true;
  }

  private needSym(text: string) {
    if (!this.sym(text)) throw this.fail(text);
  }

  /** 예약어가 아닌 이름 하나(별칭). 없으면 undefined */
  private ident(): string | undefined {
    const token = this.peek();
    if (token.type === 'quoted' || (token.type === 'word' && !this.dialect.reserved.has(token.upper))) {
      this.pos += 1;
      return unquote(token.text);
    }
    return undefined;
  }

  /** 새로 짓는 이름(후보 없음). 커서 자리면 멈춘다 */
  private newName(): string[] {
    const parts = this.qname(null);
    if (!parts) throw this.fail('name');
    return parts;
  }

  /**
   * 점으로 이은 이름을 읽는다. kind 가 있으면 커서 자리에서 그 종류를 후보로 남긴다.
   * `a.|` 처럼 점 뒤가 커서면 한정자와 함께 남기고 멈춘다.
   */
  private qname(kind: NameKind | null): string[] | null {
    const parts: string[] = [];
    for (;;) {
      if (this.atCaret()) {
        if (kind) this.expectName(kind, parts);
        if (parts.length > 0) throw new CaretStop();
        return null;
      }
      const token = this.peek();
      const named = token.type === 'quoted' || (token.type === 'word' && (parts.length > 0 || !this.dialect.reserved.has(token.upper)));
      if (!named) {
        if (parts.length > 0) throw this.fail('name');
        return null;
      }
      this.pos += 1;
      parts.push(unquote(token.text));
      // t.* 의 점은 부른 쪽이 읽는다
      if (!this.isSym('.') || this.isSym('*', 1)) return parts;
      this.pos += 1;
    }
  }

  /* ---------- 범위 ---------- */

  private pushScope() {
    this.scope = { tables: [], ctes: [], parent: this.scope };
  }

  private popScope() {
    if (this.scope.parent) this.scope = this.scope.parent;
  }

  private findCte(name: string): CteRef | undefined {
    for (let scope: Scope | undefined = this.scope; scope; scope = scope.parent) {
      const found = scope.ctes.find((item) => item.name.toUpperCase() === name.toUpperCase());
      if (found) return found;
    }
    return undefined;
  }

  private addTable(parts: string[], alias: string | undefined) {
    const name = parts[parts.length - 1]!;
    const cte = parts.length === 1 ? this.findCte(name) : undefined;
    const table: TableRef = cte ? { kind: 'cte', name, alias, columns: cte.columns } : { kind: 'table', schema: parts.length > 1 ? parts[parts.length - 2] : undefined, name, alias };
    this.scope.tables.push(table);
    this.allTables.push(table);
  }

  /* ---------- 문 ---------- */

  private statement(): void {
    if (this.atCaret()) {
      this.offer(...this.dialect.startKeywords);
      throw new CaretStop();
    }
    const custom = this.dialect.statements[this.peek().upper];
    if (custom && this.peek().type === 'word') {
      this.pos += 1;
      custom(this.api());
      return;
    }
    if (this.kw('WITH')) {
      this.withClause();
      if (this.at('SELECT') || this.isSym('(')) this.query();
      else if (this.kw('INSERT')) this.insert();
      else if (this.kw('UPDATE')) this.update();
      else if (this.kw('DELETE')) this.remove();
      else if (this.dialect.has('merge') && this.kw('MERGE')) this.merge();
      else throw this.fail('SELECT');
    } else if (this.is('SELECT') || this.isSym('(')) this.output = this.query();
    else if (this.kw('INSERT') || (this.dialect.has('replaceInto') && this.kw('REPLACE'))) this.insert();
    else if (this.kw('UPDATE')) this.update();
    else if (this.kw('DELETE')) this.remove();
    else if ((this.dialect.has('merge') || this.dialect.has('mergeKey')) && this.kw('MERGE')) this.merge();
    else if (this.kw('TRUNCATE')) {
      this.kw('TABLE');
      if (!this.qname('table')) throw this.fail('table name');
    } else if (this.kw('DROP')) this.drop();
    else if (this.kw('ALTER')) this.alter();
    else if (this.kw('CREATE')) this.create();
    else if (this.dialect.has('useStatement') && this.kw('USE')) {
      if (!this.qname('schema')) throw this.fail('name');
    } else if (this.kw('EXPLAIN')) {
      this.kw('PLAN', 'FOR');
      this.kw('ANALYZE');
      this.statement();
    } else this.skipRest();
  }

  /** 문법을 모르는 나머지를 건너뛴다. 그 안에 커서가 있으면 어림 분석으로 넘긴다 */
  private skipRest(): void {
    while (!this.atEnd()) {
      // 이미 후보를 모았으면 그대로 끝내고, 아니면 어림 분석으로 넘긴다
      if (this.peek().upper === CARET) throw this.reached ? new CaretStop() : new UnknownRegion();
      this.pos += 1;
    }
  }

  /** 여는 괄호 다음부터 짝이 맞는 닫는 괄호까지 건너뛴다 */
  private skipParens(): void {
    this.skipPair('(', ')');
  }

  /** 여는 글자 다음부터 짝이 맞는 닫는 글자까지 건너뛴다 */
  private skipPair(open: string, close: string): void {
    let depth = 1;
    while (depth > 0) {
      if (this.atCaret()) throw new CaretStop();
      if (this.atEnd()) throw this.fail(close);
      if (this.isSym(open)) depth += 1;
      else if (this.isSym(close)) depth -= 1;
      this.pos += 1;
    }
  }

  private drop(): void {
    if (this.atCaret()) {
      this.offer('TABLE', 'VIEW', 'INDEX', 'SEQUENCE');
      throw new CaretStop();
    }
    if (this.kw('TABLE') || this.kw('VIEW')) {
      this.kw('IF', 'EXISTS');
      do {
        if (!this.qname('table')) throw this.fail('table name');
      } while (this.sym(','));
    }
    this.skipRest();
  }

  private alter(): void {
    if (this.atCaret()) {
      this.offer('TABLE', 'VIEW', 'INDEX', 'SEQUENCE');
      throw new CaretStop();
    }
    if (!this.kw('TABLE')) return this.skipRest();
    this.kw('IF', 'EXISTS');
    const parts = this.qname('table');
    if (!parts) throw this.fail('table name');
    this.addTable(parts, undefined);
    if (this.atCaret()) {
      this.offer('ADD', 'DROP', 'MODIFY', 'ALTER', 'RENAME');
      throw new CaretStop();
    }
    // 있는 컬럼을 가리키는 자리만 컬럼 후보를 준다
    if (this.kw('DROP') || this.kw('MODIFY') || this.kw('ALTER') || this.kw('RENAME')) {
      const column = this.kw('COLUMN');
      if (this.atCaret() || column) this.qname('column');
    }
    this.skipRest();
  }

  private create(): void {
    this.kw('OR', 'REPLACE');
    while (this.peek().type === 'word' && CREATE_MODIFIERS.has(this.peek().upper)) this.pos += 1;
    if (this.atCaret()) {
      this.offer('TABLE', 'VIEW', 'INDEX', 'SEQUENCE');
      throw new CaretStop();
    }
    if (this.kw('TABLE')) this.createTable();
    else if (this.kw('VIEW')) {
      this.kw('IF', 'NOT', 'EXISTS');
      this.newName();
      if (this.sym('(')) this.skipParens();
      this.need('AS');
      this.query();
      // WITH CHECK OPTION / WITH READ ONLY
      if (this.is('WITH')) {
        this.pos += 1;
        this.skipRest();
      }
    } else if (this.kw('INDEX')) {
      if (this.is('CONCURRENTLY')) this.pos += 1;
      this.kw('IF', 'NOT', 'EXISTS');
      if (!this.is('ON')) this.newName();
      this.need('ON');
      if (this.is('ONLY')) this.pos += 1;
      const parts = this.qname('table');
      if (!parts) throw this.fail('table name');
      this.addTable(parts, undefined);
      // USING btree (…)
      if (this.is('USING')) {
        this.pos += 1;
        this.newName();
      }
      this.needSym('(');
      do {
        this.expression();
        if (!this.kw('ASC')) this.kw('DESC');
      } while (this.sym(','));
      this.needSym(')');
      this.skipRest();
    } else this.skipRest();
  }

  /**
   * CREATE TABLE 다음: 이름 (컬럼 정의 | 제약, …) [옵션] | 이름 [(컬럼, …)] AS 쿼리 | 이름 LIKE / PARTITION OF / OF …
   * 컬럼 정의는 이름과 자료형만 확인하고 나머지(제약, 기본값 …)는 건너뛴다
   */
  private createTable(): void {
    this.kw('IF', 'NOT', 'EXISTS');
    this.newName();
    const body = this.sym('(');
    const untyped = body && this.tableElements();
    if (this.kw('AS')) {
      this.query();
      // WITH [NO] DATA
      if (this.is('WITH')) {
        this.pos += 1;
        this.skipRest();
      }
      return;
    }
    // 자료형 없는 컬럼 목록은 AS 쿼리와만 쓴다
    if (untyped) throw this.fail('AS');
    if (!body) {
      // MySQL: CREATE TABLE t SELECT …
      if (this.is('SELECT')) {
        this.query();
        return;
      }
      if (!TABLE_SOURCE_WORDS.has(this.peek().upper)) throw this.fail('(');
    }
    this.skipRest();
  }

  /** 여는 괄호 다음의 컬럼 정의 / 제약 목록. 자료형 없는 컬럼이 있으면 true */
  private tableElements(): boolean {
    let untyped = false;
    do {
      if (this.peek().type === 'word' && TABLE_CONSTRAINT_WORDS.has(this.peek().upper)) {
        this.skipElement();
        continue;
      }
      this.newName();
      if (this.isSym(',') || this.isSym(')')) {
        untyped = true;
        continue;
      }
      this.typeName();
      this.skipElement();
    } while (this.sym(','));
    this.needSym(')');
    return untyped;
  }

  /** 괄호 짝을 맞춰 다음 , 나 ) 앞까지 건너뛴다 */
  private skipElement(): void {
    let depth = 0;
    for (;;) {
      if (this.atCaret()) throw new CaretStop();
      if (this.atEnd() || (depth === 0 && (this.isSym(',') || this.isSym(')')))) return;
      if (this.isSym('(')) depth += 1;
      else if (this.isSym(')')) depth -= 1;
      this.pos += 1;
    }
  }

  /* ---------- SELECT ---------- */

  /** WITH 다음: name [(cols)] AS (query), … */
  private withClause(): void {
    this.kw('RECURSIVE');
    do {
      const name = this.newName()[0]!;
      let columns: string[] | undefined;
      if (this.sym('(')) {
        columns = [];
        do columns.push(this.newName()[0]!);
        while (this.sym(','));
        this.needSym(')');
      }
      this.need('AS');
      this.kw('NOT');
      this.kw('MATERIALIZED');
      this.needSym('(');
      const output = this.cteBody();
      this.needSym(')');
      this.searchCycle();
      this.scope.ctes.push({ name, columns: columns ?? output });
    } while (this.sym(','));
  }

  /** CTE 본문: SELECT, 또는 INSERT / UPDATE / DELETE … RETURNING */
  private cteBody(): string[] {
    const word = this.peek().upper;
    if (this.peek().type !== 'word' || (word !== 'INSERT' && word !== 'UPDATE' && word !== 'DELETE')) return this.query();
    this.pos += 1;
    // 바뀌는 테이블은 이 CTE 안에서만 보인다
    this.pushScope();
    try {
      if (word === 'INSERT') this.insert();
      else if (word === 'UPDATE') this.update();
      else this.remove();
    } finally {
      this.popScope();
    }
    return [];
  }

  /** 재귀 CTE 의 SEARCH DEPTH | BREADTH FIRST BY … SET 이름, CYCLE 이름, … SET 이름 [TO 값 DEFAULT 값] [USING 이름] */
  private searchCycle(): void {
    if (this.is('SEARCH') && (this.is('DEPTH', 1) || this.is('BREADTH', 1))) {
      this.pos += 2;
      this.need('FIRST', 'BY');
      this.orderList();
      this.need('SET');
      this.newName();
    }
    if (this.is('CYCLE') && this.peek(1).type !== 'punct') {
      this.pos += 1;
      do this.newName();
      while (this.sym(','));
      this.need('SET');
      this.newName();
      if (this.kw('TO')) {
        this.expression('value');
        this.need('DEFAULT');
        this.expression('value');
      }
      if (this.kw('USING')) this.newName();
    }
  }

  /** 커서 자리면 SELECT 를 후보로 남긴다 */
  private isQueryStart(): boolean {
    if (this.atCaret()) {
      this.offer('SELECT');
      return false;
    }
    return this.is('SELECT') || this.is('WITH') || (this.isSym('(') && (this.is('SELECT', 1) || this.is('WITH', 1)));
  }

  /** SELECT 문(집합 연산 포함). 내보내는 컬럼 이름을 돌려준다 */
  private query(): string[] {
    if (this.kw('WITH')) this.withClause();
    // 괄호로 감싼 쿼리나 집합 연산이면 전체에 붙는 ORDER BY 가 올 수 있다
    let compound = this.isSym('(');
    const columns = this.queryTerm();
    while (this.setOperator()) {
      compound = true;
      if (!this.kw('ALL')) this.kw('DISTINCT');
      this.queryTerm();
    }
    // 집합 연산 전체에 붙는 정렬 / 개수 제한. 단일 SELECT 는 자기 ORDER BY 를 이미 읽었다(FOR UPDATE 뒤의 ORDER BY 는 틀리다)
    this.orderLimit(compound);
    // T-SQL 의 쿼리 힌트: OPTION (MAXRECURSION 100)
    if (this.is('OPTION') && this.isSym('(', 1)) {
      this.pos += 2;
      this.skipParens();
    }
    return columns;
  }

  /** UNION / INTERSECT / EXCEPT / MINUS, CUBRID 의 DIFFERENCE / INTERSECTION(예약어로 둔 방언만) */
  private setOperator(): boolean {
    if (this.kw('UNION') || this.kw('INTERSECT') || this.kw('EXCEPT') || (this.dialect.has('minus') && this.kw('MINUS'))) return true;
    return (this.dialect.reserved.has('DIFFERENCE') && this.kw('DIFFERENCE')) || (this.dialect.reserved.has('INTERSECTION') && this.kw('INTERSECTION'));
  }

  private queryTerm(): string[] {
    if (this.sym('(')) {
      const columns = this.query();
      this.needSym(')');
      return columns;
    }
    return this.selectBlock();
  }

  private selectBlock(): string[] {
    this.need('SELECT');
    this.pushScope();
    try {
      if (this.kw('DISTINCT')) {
        if (this.dialect.has('distinctOn') && this.kw('ON')) {
          this.needSym('(');
          this.expressionList();
          this.needSym(')');
        }
      } else if (!this.kw('ALL')) this.is('UNIQUE') && (this.pos += 1);
      if (this.dialect.has('top') && this.kw('TOP')) {
        if (this.sym('(')) {
          this.expression();
          this.needSym(')');
        } else this.limitValue();
        this.kw('PERCENT');
        this.kw('WITH', 'TIES');
      }
      const columns = this.selectList();
      if (this.is('INTO')) {
        this.pos += 1;
        do {
          if (this.peek().type === 'param') this.pos += 1;
          else this.newName();
        } while (this.sym(','));
      }
      if (this.kw('FROM')) this.tableRefs();
      // select 목록 바로 뒤의 커서: FROM 까지만 후보로 준다
      else if (this.atCaret()) throw new CaretStop();
      if (this.kw('WHERE')) this.expression();
      this.usingIndex();
      if (this.dialect.has('connectBy')) this.hierarchical();
      if (this.kw('GROUP', 'BY')) this.groupBy();
      if (this.kw('HAVING')) {
        this.expression();
        // Oracle: HAVING 이 GROUP BY 앞에 와도 된다
        if (this.is('GROUP') && this.is('BY', 1)) {
          this.pos += 2;
          this.groupBy();
        }
      }
      if (this.dialect.has('connectBy')) this.hierarchical();
      this.windowClause();
      if (this.dialect.has('qualify') && this.kw('QUALIFY')) this.expression();
      this.orderLimit();
      this.forClause();
      return columns;
    } finally {
      this.popScope();
    }
  }

  /** CUBRID: WHERE 뒤의 USING INDEX 이름[(+)], … | NONE */
  private usingIndex(): void {
    if (!(this.dialect.has('indexHint') && this.is('USING') && this.is('INDEX', 1))) return;
    this.pos += 2;
    do {
      this.newName();
      this.sym('(+)');
    } while (this.sym(','));
  }

  /** GROUP BY 다음: 식, (), GROUPING SETS (…), ROLLUP (…), CUBE (…) */
  private groupBy(): void {
    this.groupingList();
    this.kw('WITH', 'ROLLUP');
  }

  private groupingList(): void {
    do {
      if (this.is('GROUPING') && this.is('SETS', 1)) {
        this.pos += 2;
        this.needSym('(');
        this.groupingList();
        this.needSym(')');
      } else if (this.isSym('(') && this.isSym(')', 1)) this.pos += 2;
      else this.expression();
    } while (this.sym(','));
  }

  /** WINDOW 이름 AS (…), … */
  private windowClause(): void {
    if (!(this.is('WINDOW') && this.peek(1).type !== 'punct' && this.is('AS', 2))) return;
    this.pos += 1;
    do {
      this.newName();
      this.need('AS');
      this.needSym('(');
      this.windowSpec();
    } while (this.sym(','));
  }

  /** 여는 괄호 다음의 창 정의: [이름] [PARTITION BY …] [ORDER BY …] [ROWS | RANGE | GROUPS …] ) */
  private windowSpec(): void {
    const token = this.peek();
    if ((token.type === 'word' && !WINDOW_SPEC_WORDS.has(token.upper)) || token.type === 'quoted') this.pos += 1;
    if (this.kw('PARTITION', 'BY')) this.expressionList();
    if (this.kw('ORDER', 'BY')) this.orderList();
    // ROWS / RANGE 틀은 건너뛴다
    if (this.kw('ROWS') || this.kw('RANGE') || this.kw('GROUPS')) this.skipParens();
    else this.needSym(')');
  }

  /**
   * 문 끝의 잠금 / 출력 절.
   * FOR UPDATE | FOR NO KEY UPDATE | FOR SHARE | FOR KEY SHARE [OF …] [NOWAIT | WAIT n | SKIP LOCKED],
   * LOCK IN SHARE MODE, FOR JSON | XML …
   */
  private forClause(): void {
    if (this.is('LOCK') && this.is('IN', 1)) {
      this.pos += 2;
      this.need('SHARE', 'MODE');
      return;
    }
    if (this.is('FOR') && (this.is('JSON', 1) || this.is('XML', 1) || this.is('BROWSE', 1))) {
      this.pos += 2;
      // PATH, ROOT('x'), INCLUDE_NULL_VALUES …
      do {
        if (this.peek().type !== 'word' || this.atStatementStart()) break;
        this.pos += 1;
        if (this.sym('(')) this.skipParens();
      } while (this.sym(','));
      return;
    }
    let locking = this.kw('FOR', 'UPDATE');
    if (!locking && this.is('FOR') && (this.is('SHARE', 1) || this.is('NO', 1) || this.is('KEY', 1))) {
      this.pos += 1;
      if (this.is('NO')) this.pos += 1;
      if (this.is('KEY')) this.pos += 1;
      if (!this.kw('SHARE')) this.need('UPDATE');
      locking = true;
    }
    if (!locking) return;
    if (this.kw('OF')) {
      do this.qname('column');
      while (this.sym(','));
    }
    if (this.is('WAIT')) {
      this.pos += 1;
      this.limitValue();
    } else if (!this.kw('NOWAIT')) this.kw('SKIP', 'LOCKED');
  }

  /** START WITH … CONNECT BY … (순서는 어느 쪽이 먼저여도 된다) */
  private hierarchical(): void {
    for (let i = 0; i < 2; i += 1) {
      if (this.kw('START', 'WITH')) this.expression();
      else if (this.kw('CONNECT', 'BY')) {
        this.kw('NOCYCLE');
        this.expression();
      }
    }
  }

  private selectList(): string[] {
    const columns: string[] = [];
    do {
      if (this.sym('*')) continue;
      const name = this.expression();
      let alias: string | undefined;
      if (this.kw('AS')) {
        if (this.peek().type === 'string') {
          alias = this.peek().text.slice(1, -1);
          this.pos += 1;
        } else alias = this.newName()[0];
      } else alias = this.ident();
      const output = alias ?? name;
      if (output) columns.push(output);
    } while (this.sym(','));
    return columns;
  }

  /** 개수 자리(숫자 / 파라미터). 컬럼 후보를 주지 않는다 */
  private limitValue(): void {
    if (this.atCaret()) throw new CaretStop();
    const token = this.peek();
    // LIMIT ALL
    if (token.type === 'number' || token.type === 'param' || this.is('ALL')) this.pos += 1;
    else if (this.sym('(')) {
      this.expression();
      this.needSym(')');
    } else if (!this.ident()) throw this.fail('number');
  }

  /** [ORDER BY …] [LIMIT … | OFFSET … | FETCH …]. order 가 false 면 ORDER BY 는 읽지 않는다 */
  private orderLimit(order = true): void {
    if (order && (this.kw('ORDER', 'BY') || this.kw('ORDER', 'SIBLINGS', 'BY'))) {
      this.orderList();
      // CUBRID: ORDER BY … FOR ORDERBY_NUM() BETWEEN 1 AND 10
      if (this.is('FOR') && this.is('ORDERBY_NUM', 1)) {
        this.pos += 1;
        this.expression();
      }
    }
    if (this.dialect.has('limitOffset') && this.kw('LIMIT')) {
      this.limitValue();
      if (this.kw('OFFSET')) this.limitValue();
      else if (this.dialect.has('limitComma') && this.sym(',')) this.limitValue();
    }
    if (this.dialect.has('offsetRows') && this.kw('OFFSET')) {
      this.limitValue();
      if (!this.kw('ROWS')) this.kw('ROW');
    }
    if (this.dialect.has('fetchFirst') && this.kw('FETCH')) {
      if (!this.kw('FIRST')) this.need('NEXT');
      if (!this.kw('ROWS') && !this.kw('ROW')) {
        this.limitValue();
        this.kw('PERCENT');
        if (!this.kw('ROWS')) this.need('ROW');
      }
      if (!this.kw('ONLY')) this.need('WITH', 'TIES');
    }
  }

  private orderList(): void {
    do {
      this.expression();
      if (!this.kw('ASC')) this.kw('DESC');
      if (this.kw('NULLS') && !this.kw('FIRST')) this.need('LAST');
    } while (this.sym(','));
  }

  /* ---------- FROM ---------- */

  private tableRefs(): void {
    this.tablePrimary();
    for (;;) {
      if (this.sym(',')) this.tablePrimary();
      else if (!this.join()) break;
    }
  }

  private tableAlias(): string | undefined {
    if (this.kw('AS')) return this.newName()[0];
    return this.ident();
  }

  /** 별칭 뒤의 (컬럼, …). 없으면 undefined */
  private aliasColumns(): string[] | undefined {
    if (!this.sym('(')) return undefined;
    const names: string[] = [];
    do names.push(this.newName()[0]!);
    while (this.sym(','));
    this.needSym(')');
    return names;
  }

  /** 테이블 이름 [별칭], (서브쿼리) 별칭, (VALUES …) 별칭, 함수(…) 별칭, ROWS FROM (…) */
  private tablePrimary(): void {
    if (this.dialect.has('lateral')) this.kw('LATERAL');
    if (this.sym('(')) {
      if (this.is('VALUES')) {
        // (VALUES (…), (…)) AS 별칭(컬럼, …)
        this.pos += 1;
        this.valueRows();
        this.needSym(')');
        this.derivedTable([]);
      } else if (this.isQueryStart()) {
        const columns = this.query();
        this.needSym(')');
        this.derivedTable(columns);
      } else {
        this.tableRefs();
        this.needSym(')');
      }
      return;
    }
    // ROWS FROM (함수(…) [AS (컬럼 정의)], …)
    if (this.is('ROWS') && this.is('FROM', 1) && this.isSym('(', 2)) {
      this.pos += 3;
      do {
        const parts = this.qname(null);
        if (!parts) throw this.fail('function');
        this.needSym('(');
        this.functionArgs(parts[parts.length - 1]!.toUpperCase());
        if (this.is('AS') && this.isSym('(', 1)) {
          this.pos += 2;
          this.columnDefinitions();
        }
      } while (this.sym(','));
      this.needSym(')');
      this.tableFunctionTail('');
      return;
    }
    const parts = this.qname('table');
    if (!parts) throw this.fail('table name');
    if (this.sym('(')) {
      // 테이블 함수: unnest(…), table(…), generate_series(…)
      this.functionArgs(parts[parts.length - 1]!.toUpperCase());
      this.tableFunctionTail(parts.join('.'));
      return;
    }
    this.temporal();
    this.addTable(parts, this.tableAlias());
    if (this.dialect.has('tableHint') && this.kw('WITH')) {
      this.needSym('(');
      this.skipParens();
    }
    this.indexHints();
  }

  /** 여는 괄호 다음의 컬럼 정의: 이름 타입 [COLLATE 이름], … ) */
  private columnDefinitions(): void {
    do {
      this.newName();
      this.typeName();
      this.collate();
    } while (this.sym(','));
    this.needSym(')');
  }

  /** (서브쿼리) / (VALUES …) 뒤의 별칭과 컬럼 이름 */
  private derivedTable(columns: string[]): void {
    const alias = this.tableAlias();
    const names = (alias ? this.aliasColumns() : undefined) ?? columns;
    const table: TableRef = { kind: 'subquery', name: '', alias, columns: names };
    this.scope.tables.push(table);
    this.allTables.push(table);
  }

  /** 테이블 함수 뒤: [WITH ORDINALITY] [AS] 별칭 [(컬럼 [타입], …)] */
  private tableFunctionTail(name: string): void {
    if (this.is('WITH') && this.is('ORDINALITY', 1)) this.pos += 2;
    const alias = this.tableAlias();
    if (alias && this.sym('(')) this.skipParens();
    this.scope.tables.push({ kind: 'subquery', name, alias });
  }

  /** 테이블 이름 뒤의 FOR SYSTEM_TIME AS OF … | ALL | BETWEEN … AND … | FROM … TO … */
  private temporal(): void {
    if (!(this.is('FOR') && this.is('SYSTEM_TIME', 1))) return;
    this.pos += 2;
    if (this.kw('ALL')) return;
    if (this.kw('AS', 'OF')) this.arithmetic('value');
    else if (this.kw('BETWEEN')) {
      this.arithmetic('value');
      this.need('AND');
      this.arithmetic('value');
    } else if (this.kw('FROM')) {
      this.arithmetic('value');
      this.need('TO');
      this.arithmetic('value');
    } else {
      this.need('CONTAINED', 'IN');
      this.needSym('(');
      this.expressionList('value');
      this.needSym(')');
    }
  }

  /** MySQL / CUBRID: 별칭 뒤의 USE | FORCE | IGNORE INDEX | KEY [FOR …] (…), … */
  private indexHints(): void {
    if (!this.dialect.has('indexHint')) return;
    while ((this.is('USE') || this.is('FORCE') || this.is('IGNORE')) && (this.is('INDEX', 1) || this.is('KEY', 1))) {
      this.pos += 2;
      if (this.kw('FOR')) {
        if (!this.kw('JOIN')) {
          if (!this.kw('ORDER')) this.need('GROUP');
          this.need('BY');
        }
      }
      this.needSym('(');
      this.skipParens();
      // 이어 쓴 힌트: USE INDEX (a), FORCE INDEX (b)
      if (this.isSym(',') && (this.is('USE', 1) || this.is('FORCE', 1) || this.is('IGNORE', 1)) && (this.is('INDEX', 2) || this.is('KEY', 2))) this.pos += 1;
    }
  }

  private joinKeywords(): string[] {
    const list = ['JOIN', 'INNER JOIN', 'LEFT JOIN', 'RIGHT JOIN'];
    if (this.dialect.reserved.has('FULL')) list.push('FULL JOIN');
    list.push('CROSS JOIN');
    if (this.dialect.has('apply')) list.push('CROSS APPLY', 'OUTER APPLY');
    if (this.dialect.has('straightJoin')) list.push('STRAIGHT_JOIN');
    return list;
  }

  /** 다음이 조인의 시작인지(읽지 않고 후보로도 남기지 않는다) */
  private isJoinStart(): boolean {
    if (this.is('JOIN') || this.is('INNER') || this.is('LEFT') || this.is('RIGHT') || this.is('CROSS') || this.is('NATURAL')) return true;
    return (this.is('FULL') && this.dialect.reserved.has('FULL')) || (this.dialect.has('straightJoin') && this.is('STRAIGHT_JOIN'));
  }

  private join(): boolean {
    if (this.atCaret()) {
      this.offer(...this.joinKeywords());
      return false;
    }
    const natural = this.kw('NATURAL');
    let typed = natural;
    // 바깥 조인(NATURAL 이 아닌)은 ON / USING 이 꼭 있어야 한다
    let outer = false;
    if (this.kw('INNER')) typed = true;
    else if (this.kw('CROSS')) {
      typed = true;
      if (this.dialect.has('apply') && this.kw('APPLY')) {
        this.tablePrimary();
        return true;
      }
    } else if ((this.is('LEFT') || this.is('RIGHT') || (this.is('FULL') && this.dialect.reserved.has('FULL'))) && (this.pos += 1)) {
      typed = true;
      outer = !natural;
      this.kw('OUTER');
    } else if (this.dialect.has('apply') && this.is('OUTER') && this.is('APPLY', 1)) {
      this.pos += 2;
      this.tablePrimary();
      return true;
    }
    if (!this.kw('JOIN') && !(this.dialect.has('straightJoin') && this.kw('STRAIGHT_JOIN'))) {
      if (typed) throw this.fail('JOIN');
      return false;
    }
    this.tablePrimary();
    // a JOIN b JOIN c ON … ON … : 안쪽 조인이 먼저 ON 을 가져간다
    while (this.isJoinStart()) this.join();
    if (this.kw('ON')) this.expression();
    else if (this.kw('USING')) {
      this.needSym('(');
      this.columnList();
      this.needSym(')');
    } else if (outer) throw this.fail('ON');
    return true;
  }

  /* ---------- DML ---------- */

  private columnList(): void {
    do {
      if (!this.qname('column')) throw this.fail('column name');
    } while (this.sym(','));
  }

  /** col = 값, (a, b) = (…), @변수 = 값, col += 값, … */
  private assignments(): void {
    do {
      if (this.sym('(')) {
        this.columnList();
        this.needSym(')');
      } else if (this.peek().type === 'param') this.pos += 1;
      else if (!this.qname('column')) throw this.fail('column name');
      if (!this.sym('=') && !this.sym('+=') && !this.sym('-=') && !this.sym('*=') && !this.sym('/=')) throw this.fail('=');
      this.expression('value');
    } while (this.sym(','));
  }

  private valueRows(): void {
    do {
      this.needSym('(');
      if (!this.sym(')')) {
        this.expressionList('value');
        this.needSym(')');
      }
    } while (this.sym(','));
  }

  /** RETURNING …, Oracle 은 RETURN … 도 된다 */
  private returning(): void {
    if (!this.dialect.has('returning')) return;
    if (this.kw('RETURNING') || (this.is('RETURN') && (this.pos += 1))) {
      this.selectList();
      if (this.is('INTO')) this.skipRest();
    }
  }

  /** OUTPUT … [INTO 테이블 | @변수 [(컬럼, …)]] */
  private outputClause(): void {
    if (this.dialect.has('outputClause') && this.kw('OUTPUT')) {
      this.selectList();
      if (this.is('INTO')) {
        this.pos += 1;
        if (this.peek().type === 'param') this.pos += 1;
        else this.newName();
        this.aliasColumns();
      }
    }
  }

  /** INSERT / REPLACE 다음 */
  private insert(): void {
    if (this.is('IGNORE')) this.pos += 1;
    // insert 바로 뒤의 커서: INTO 만 후보로 준다
    if (!this.kw('INTO') && this.atCaret()) throw new CaretStop();
    const parts = this.qname('table');
    if (!parts) throw this.fail('table name');
    this.addTable(parts, this.is('AS') ? this.tableAlias() : undefined);
    if (this.sym('(')) {
      if (this.isQueryStart()) {
        this.query();
        this.needSym(')');
        return;
      }
      this.columnList();
      this.needSym(')');
    }
    this.outputClause();
    if (this.kw('VALUES') || (this.is('VALUE') && (this.pos += 1))) this.valueRows();
    else if (!this.kw('DEFAULT', 'VALUES')) {
      // DEFAULT VALUES 는 값이 없다
      if (this.dialect.has('insertSet') && this.kw('SET')) this.assignments();
      else if (this.at('SELECT') || this.is('WITH') || this.isSym('(')) this.query();
      else throw this.fail('VALUES');
    }
    // MySQL 8: VALUES (…) AS new [(컬럼, …)] ON DUPLICATE KEY UPDATE …
    if (this.dialect.has('onDuplicateKey') && this.is('AS')) {
      this.pos += 1;
      this.newName();
      this.aliasColumns();
    }
    if (this.dialect.has('onDuplicateKey') && this.kw('ON', 'DUPLICATE', 'KEY', 'UPDATE')) this.assignments();
    if (this.dialect.has('onConflict') && this.kw('ON', 'CONFLICT')) {
      if (this.sym('(')) {
        this.columnList();
        this.needSym(')');
      } else if (this.kw('ON', 'CONSTRAINT')) this.newName();
      this.need('DO');
      if (!this.kw('NOTHING')) {
        this.need('UPDATE', 'SET');
        this.assignments();
        if (this.kw('WHERE')) this.expression();
      }
    }
    this.returning();
  }

  /** UPDATE 다음 */
  private update(): void {
    if (this.dialect.has('top') && this.is('TOP')) {
      this.pos += 1;
      this.limitValue();
    }
    if (this.dialect.has('dmlJoin')) this.tableRefs();
    else this.tablePrimary();
    this.need('SET');
    this.assignments();
    this.outputClause();
    if (this.dialect.has('dmlFrom') && this.kw('FROM')) this.tableRefs();
    if (this.kw('WHERE')) this.expression();
    if (this.dialect.has('dmlLimit')) this.orderLimit();
    this.returning();
  }

  /** DELETE 다음 */
  private remove(): void {
    if (this.dialect.has('top') && this.is('TOP')) {
      this.pos += 1;
      this.limitValue();
    }
    const from = this.kw('FROM');
    // delete 바로 뒤의 커서: FROM 만 후보로 준다
    if (!from && this.atCaret()) throw new CaretStop();
    if (!from && this.dialect.has('dmlJoin') && this.multiTableDelete()) return;
    this.tablePrimary();
    this.outputClause();
    if (this.dialect.has('dmlFrom') && (this.kw('FROM') || this.kw('USING'))) this.tableRefs();
    if (this.kw('WHERE')) this.expression();
    if (this.dialect.has('dmlLimit')) this.orderLimit();
    this.returning();
  }

  /**
   * MySQL: DELETE t1[.*], t2 FROM t1 JOIN t2 … WHERE …
   * 지울 테이블 목록 뒤에 FROM / USING 이 없으면 읽은 것을 되돌리고 false
   */
  private multiTableDelete(): boolean {
    const start = this.pos;
    do {
      if (!this.qname(null)) break;
      if (this.isSym('.') && this.isSym('*', 1)) this.pos += 2;
    } while (this.sym(','));
    if (!this.is('FROM') && !this.is('USING')) {
      this.pos = start;
      return false;
    }
    this.pos += 1;
    this.tableRefs();
    if (this.kw('WHERE')) this.expression();
    return true;
  }

  /** MERGE 다음 */
  private merge(): void {
    // T-SQL 은 INTO 를 생략할 수 있다
    if (!this.kw('INTO') && !this.dialect.has('outputClause')) throw this.fail('INTO');
    const parts = this.qname('table');
    if (!parts) throw this.fail('table name');
    if (this.dialect.has('mergeKey') && (this.isSym('(') || this.is('KEY') || this.is('VALUES'))) {
      // H2: MERGE INTO t (cols) KEY (cols) VALUES (…)
      this.addTable(parts, undefined);
      if (this.sym('(')) {
        this.columnList();
        this.needSym(')');
      }
      if (this.kw('KEY')) {
        this.needSym('(');
        this.columnList();
        this.needSym(')');
      }
      if (this.kw('VALUES')) this.valueRows();
      else this.query();
      return;
    }
    // MERGE INTO t WITH (HOLDLOCK) AS s
    if (this.dialect.has('tableHint') && this.is('WITH') && this.isSym('(', 1)) {
      this.pos += 2;
      this.skipParens();
    }
    this.addTable(parts, this.tableAlias());
    this.need('USING');
    this.tablePrimary();
    this.need('ON');
    this.expression();
    while (this.kw('WHEN')) {
      this.kw('NOT');
      this.need('MATCHED');
      if (this.kw('BY') && !this.kw('TARGET')) this.need('SOURCE');
      if (this.kw('AND')) this.expression();
      this.need('THEN');
      if (this.kw('UPDATE')) {
        this.need('SET');
        this.assignments();
        if (this.kw('WHERE')) this.expression();
        if (this.kw('DELETE')) {
          this.need('WHERE');
          this.expression();
        }
      } else if (this.is('DO') && this.is('NOTHING', 1)) this.pos += 2;
      else if (!this.kw('DELETE')) {
        this.need('INSERT');
        if (this.sym('(')) {
          this.columnList();
          this.needSym(')');
        }
        this.need('VALUES');
        this.valueRows();
        if (this.kw('WHERE')) this.expression();
      }
    }
    this.outputClause();
  }

  /* ---------- 식 ---------- */

  private expressionList(kind: NameKind = 'column'): void {
    do this.expression(kind);
    while (this.sym(','));
  }

  /** MySQL 의 && / || / ! (logicalSymbols) */
  private logical(text: string): boolean {
    return this.dialect.has('logicalSymbols') && this.sym(text);
  }

  /** 식. 컬럼 이름 하나뿐이면 그 이름을 돌려준다(내보내는 컬럼 이름용) */
  private expression(kind: NameKind = 'column'): string | undefined {
    let name = this.andExpression(kind);
    while (this.kw('OR') || (this.is('XOR') && (this.pos += 1)) || this.logical('||')) {
      this.andExpression(kind);
      name = undefined;
    }
    return name;
  }

  private andExpression(kind: NameKind): string | undefined {
    let name = this.notExpression(kind);
    while (this.kw('AND') || this.logical('&&')) {
      this.notExpression(kind);
      name = undefined;
    }
    return name;
  }

  private notExpression(kind: NameKind): string | undefined {
    if (this.is('NOT') || (this.dialect.has('logicalSymbols') && this.isSym('!'))) {
      this.pos += 1;
      this.notExpression(kind);
      return undefined;
    }
    return this.comparison(kind);
  }

  private subquery(): void {
    this.needSym('(');
    this.query();
    this.needSym(')');
  }

  private comparison(kind: NameKind): string | undefined {
    if (this.is('EXISTS')) {
      this.pos += 1;
      this.subquery();
      return undefined;
    }
    const name = this.arithmetic(kind);
    if (this.atCaret()) {
      this.offer(...COMPARISON_KEYWORDS);
      if (this.dialect.has('ilike')) this.offer('ILIKE');
      return name;
    }
    const token = this.peek();
    if (token.type === 'operator' && COMPARE.has(token.text)) {
      this.pos += 1;
      if (this.kw('ANY') || this.kw('ALL') || this.kw('SOME')) {
        // = ANY (서브쿼리), = ANY (array[…])
        this.needSym('(');
        if (this.isQueryStart()) this.query();
        else this.expressionList(kind);
        this.needSym(')');
      } else this.arithmetic(kind);
      return undefined;
    }
    if (this.kw('IS')) {
      this.kw('NOT');
      if (this.kw('DISTINCT', 'FROM')) this.arithmetic(kind);
      else if (!this.kw('NULL') && !this.kw('TRUE') && !this.kw('FALSE') && !this.kw('UNKNOWN')) throw this.fail('NULL');
      return undefined;
    }
    const not = this.kw('NOT');
    if (this.kw('IN')) {
      this.needSym('(');
      if (this.isQueryStart()) this.query();
      else this.expressionList(kind);
      this.needSym(')');
      return undefined;
    }
    if (this.kw('LIKE') || (this.dialect.has('ilike') && this.kw('ILIKE')) || (this.dialect.has('regexpOperator') && (this.kw('REGEXP') || this.kw('RLIKE'))) || (this.is('SIMILAR') && this.is('TO', 1) && (this.pos += 2))) {
      this.arithmetic(kind);
      if (this.kw('ESCAPE')) this.arithmetic(kind);
      return undefined;
    }
    if (this.kw('BETWEEN')) {
      this.arithmetic(kind);
      this.need('AND');
      this.arithmetic(kind);
      return undefined;
    }
    if (not) throw this.fail('IN');
    return name;
  }

  /** 두 식 사이의 연산자인지 */
  private isBinaryOperator(): boolean {
    const token = this.peek();
    if (token.type === 'operator') {
      // MySQL 의 && / || 는 AND / OR 이다
      if (this.dialect.has('logicalSymbols') && (token.text === '||' || token.text === '&&')) return false;
      return ARITHMETIC.has(token.text);
    }
    if (token.type === 'param') return token.text === '?' && this.dialect.has('questionOperator');
    return this.is('DIV') || this.is('MOD');
  }

  private arithmetic(kind: NameKind): string | undefined {
    let name = this.unary(kind);
    while (this.isBinaryOperator()) {
      this.pos += 1;
      this.unary(kind);
      name = undefined;
    }
    return name;
  }

  private unary(kind: NameKind): string | undefined {
    const token = this.peek();
    if (token.type === 'operator' && (token.text === '+' || token.text === '-' || token.text === '~')) {
      this.pos += 1;
      this.unary(kind);
      return undefined;
    }
    if (this.dialect.has('connectBy') && (this.is('PRIOR') || this.is('CONNECT_BY_ROOT'))) this.pos += 1;
    const name = this.primary(kind);
    // 뒤에 붙는 것: ::type, [n], AT TIME ZONE …, COLLATE …, DAY(9) TO SECOND, (+)
    for (;;) {
      if (this.dialect.has('doubleColonCast') && this.sym('::')) this.typeName();
      else if (this.dialect.has('arraySyntax') && this.sym('[')) this.skipPair('[', ']');
      else if (this.is('AT') && this.is('TIME', 1) && this.is('ZONE', 2)) {
        this.pos += 3;
        this.primary(kind);
      } else if (this.is('AT') && this.is('LOCAL', 1)) this.pos += 2;
      else if (this.collate()) continue;
      else if (!(this.dialect.has('connectBy') && this.intervalQualifier(true)) && !this.sym('(+)')) break;
    }
    return name;
  }

  /**
   * 기간 단위: DAY [(n)] [TO SECOND [(n)]]. 읽었으면 true.
   * strict 면 뒤에 ( 나 TO 가 올 때만 읽는다(Oracle: (a - b) DAY(9) TO SECOND)
   */
  private intervalQualifier(strict: boolean): boolean {
    const token = this.peek();
    if (token.type !== 'word' || !INTERVAL_UNIT.test(token.upper)) return false;
    if (strict && !this.isSym('(', 1) && !this.is('TO', 1)) return false;
    this.pos += 1;
    if (this.sym('(')) this.skipParens();
    if (this.is('TO') && this.peek(1).type === 'word' && INTERVAL_UNIT.test(this.peek(1).upper)) {
      this.pos += 2;
      if (this.sym('(')) this.skipParens();
    }
    return true;
  }

  private typeName(): void {
    if (this.atCaret()) {
      this.expectName('type', []);
      throw new CaretStop();
    }
    if (this.peek().type !== 'word' && this.peek().type !== 'quoted') throw this.fail('type');
    this.pos += 1;
    // double precision, varchar(10), timestamp(6) with time zone, integer[]
    const suffix = () => {
      while (this.peek().type === 'word' && TYPE_SUFFIX.has(this.peek().upper)) this.pos += 1;
    };
    suffix();
    if (this.sym('(')) {
      this.skipParens();
      suffix();
    }
    while (this.dialect.has('arraySyntax') && this.sym('[')) this.skipPair('[', ']');
  }

  /** COLLATE 이름 */
  private collate(): boolean {
    if (!this.is('COLLATE')) return false;
    this.pos += 1;
    this.newName();
    return true;
  }

  private caseExpression(kind: NameKind): void {
    if (!this.at('WHEN')) this.expression(kind);
    this.need('WHEN');
    do {
      this.expression(kind);
      this.need('THEN');
      this.expression(kind);
    } while (this.kw('WHEN'));
    if (this.kw('ELSE')) this.expression(kind);
    this.need('END');
  }

  /** 여는 괄호 다음의 함수 인자와 뒤따르는 KEEP / WITHIN GROUP / FILTER / OVER */
  private functionCall(name: string): void {
    this.functionArgs(name);
    // Oracle: max(x) KEEP (DENSE_RANK FIRST | LAST ORDER BY …)
    if (this.is('KEEP') && this.isSym('(', 1)) {
      this.pos += 2;
      this.need('DENSE_RANK');
      if (!this.kw('FIRST')) this.need('LAST');
      this.need('ORDER', 'BY');
      this.orderList();
      this.needSym(')');
    }
    if (this.kw('WITHIN', 'GROUP')) {
      this.needSym('(');
      this.need('ORDER', 'BY');
      this.orderList();
      this.needSym(')');
    }
    if (this.kw('FILTER')) {
      this.needSym('(');
      this.need('WHERE');
      this.expression();
      this.needSym(')');
    }
    if (this.kw('OVER')) {
      if (this.sym('(')) this.windowSpec();
      else this.newName();
    }
  }

  /** 여는 괄호 다음의 함수 인자(닫는 괄호까지) */
  private functionArgs(name: string): void {
    if (this.sym(')')) return;
    // array(select …), cursor(select …)
    if (this.is('SELECT') || this.is('WITH')) {
      this.query();
      this.needSym(')');
      return;
    }
    const between = ARGUMENT_KEYWORDS[name] ?? [];
    if (!this.kw('DISTINCT')) (this.is('ALL') || this.is('UNIQUE')) && (this.pos += 1);
    do {
      if (this.sym('*')) continue;
      // trim(both 'x' from name) 의 앞 낱말
      if (name === 'TRIM' && (this.is('BOTH') || this.is('LEADING') || this.is('TRAILING'))) this.pos += 1;
      // xmlparse(document '…') 의 앞 낱말
      if (ARGUMENT_PREFIX[name]?.some((word) => this.is(word)) && !this.isSym(',', 1) && !this.isSym(')', 1)) this.pos += 1;
      // 이름 붙인 인자: f(low => 1)
      if ((this.peek().type === 'word' || this.peek().type === 'quoted') && this.isSym('=>', 1)) this.pos += 2;
      if (!between.some((word) => this.is(word))) this.expression();
      while (between.some((word) => this.kw(word))) {
        if (name === 'CONVERT') this.typeName();
        else this.expression();
      }
      // cast 처럼 쓰는 함수: convert(expr, type), try_cast(expr as type)
      if (this.is('AS') && (this.pos += 1)) this.typeName();
    } while (this.sym(','));
    if (ORDERED_AGGREGATES.has(name) && this.kw('ORDER', 'BY')) this.orderList();
    if (name === 'GROUP_CONCAT' && this.kw('SEPARATOR')) this.expression();
    this.needSym(')');
  }

  /** ( 다음의 서브쿼리. ((select …) > 0 or …) 처럼 괄호로 시작하는 식이면 식으로 다시 읽는다 */
  private parenQuery(kind: NameKind): void {
    if (this.isSym('(')) {
      const start = this.pos;
      const tables = this.allTables.length;
      try {
        this.query();
        this.needSym(')');
        return;
      } catch (error) {
        // 문법 오류는 커서에 닿기 전에만 난다(커서 자리의 실패는 CaretStop). 읽은 것을 되돌린다
        if (!(error instanceof SqlSyntaxError)) throw error;
      }
      this.pos = start;
      this.allTables.length = tables;
      this.expressionList(kind);
    } else this.query();
    this.needSym(')');
  }

  /** [ 다음의 배열 / { 다음의 컬렉션 값(닫는 글자까지) */
  private listUntil(close: string, kind: NameKind): void {
    if (this.sym(close)) return;
    this.expressionList(kind);
    this.needSym(close);
  }

  /** { 다음의 항목(닫는 } 까지): {1, 2}(집합), {'a': 1, 'b': 2}(맵) */
  private braceItems(kind: NameKind): void {
    if (this.sym('}')) return;
    do {
      this.expression(kind);
      // 'a':1 처럼 붙여 쓰면 렉서가 :1 을 파라미터로 읽는다. 식 뒤에는 파라미터가 올 수 없으므로 값으로 본다
      if (this.peek().type === 'param' && this.peek().text.startsWith(':')) this.pos += 1;
      else if (this.sym(':')) this.expression(kind);
    } while (this.sym(','));
    this.needSym('}');
  }

  /**
   * TIME / TIMESTAMP 뒤에 (정밀도), WITH [LOCAL] TIME ZONE, WITHOUT TIME ZONE 이 오고 그 뒤가 문자열이면
   * 문자열까지의 토큰 수. 아니면 0(컬럼 이름 time 일 수 있다)
   */
  private timeLiteralLength(): number {
    let k = 1;
    if (this.isSym('(', k)) {
      if (this.peek(k + 1).type !== 'number' || !this.isSym(')', k + 2)) return 0;
      k += 3;
    }
    if (this.is('WITH', k) || this.is('WITHOUT', k)) {
      const withZone = this.is('WITH', k);
      k += 1;
      if (withZone && this.is('LOCAL', k)) k += 1;
      if (!this.is('TIME', k) || !this.is('ZONE', k + 1)) return 0;
      k += 2;
    }
    return k > 1 && this.peek(k).type === 'string' ? k + 1 : 0;
  }

  /** 지금 낱말이 타입 이름이고 바로 뒤가 문자열이면(타입 리터럴) 그 토큰 수. 아니면 0 */
  private typedLiteralLength(word: string): number {
    // type 'string' 을 모든 타입에 쓰는 방언(PostgreSQL 계열)
    const anyType = this.dialect.has('doubleColonCast') && this.dialect.has('distinctOn');
    if (this.peek(1).type === 'string') {
      if (this.dialect.reserved.has(word)) return 0;
      return anyType || TYPED_LITERALS.has(word) || this.dialect.dataTypes.includes(word) ? 2 : 0;
    }
    // 스키마가 붙은 타입: pg_catalog.int4 '1'
    if (anyType && this.isSym('.', 1) && this.peek(2).type === 'word' && this.peek(3).type === 'string') return 4;
    return 0;
  }

  private primary(kind: NameKind): string | undefined {
    if (this.atCaret()) {
      this.expectName(kind, []);
      this.offer(...OPERAND_KEYWORDS);
      if (kind === 'value') this.offer('DEFAULT');
      throw new CaretStop();
    }
    const token = this.peek();
    if (token.type === 'number' || token.type === 'string' || token.type === 'param') {
      this.pos += 1;
      // 'a' 'b' 처럼 이어 쓴 문자열
      while (token.type === 'string' && this.peek().type === 'string') this.pos += 1;
      return undefined;
    }
    if (this.sym('(')) {
      if (this.isQueryStart()) this.parenQuery(kind);
      else {
        this.expressionList(kind);
        this.needSym(')');
      }
      return undefined;
    }
    if (this.sym('*')) return undefined;
    // ARRAY[…], [ 안의 [ ]
    if (this.dialect.has('arraySyntax') && (this.isSym('[') || (this.is('ARRAY') && this.isSym('[', 1)))) {
      if (token.type === 'word') this.pos += 1;
      this.pos += 1;
      this.listUntil(']', kind);
      return undefined;
    }
    // {1, 2}, SET {…}, LIST {…}
    if (this.dialect.has('collectionLiteral') && (this.isSym('{') || (token.type === 'word' && COLLECTION_WORDS.has(token.upper) && this.isSym('{', 1)))) {
      if (token.type === 'word') this.pos += 1;
      this.pos += 1;
      this.braceItems(kind);
      return undefined;
    }
    if (token.type === 'word') {
      const word = token.upper;
      // NEXT VALUE FOR 시퀀스, PREVIOUS VALUE FOR 시퀀스
      if ((word === 'NEXT' || word === 'PREVIOUS') && this.is('VALUE', 1) && this.is('FOR', 2)) {
        this.pos += 3;
        this.newName();
        return undefined;
      }
      if (word === 'CASE') {
        this.pos += 1;
        this.caseExpression(kind);
        return undefined;
      }
      if (word === 'EXISTS') {
        this.pos += 1;
        this.subquery();
        return undefined;
      }
      if (word === 'NULL' || word === 'TRUE' || word === 'FALSE' || word === 'DEFAULT') {
        this.pos += 1;
        return undefined;
      }
      if ((word === 'CAST' || word === 'TRY_CAST') && this.isSym('(', 1)) {
        this.pos += 2;
        this.expression(kind);
        this.need('AS');
        this.typeName();
        this.needSym(')');
        return undefined;
      }
      if (word === 'INTERVAL' && this.peek(1).type !== 'punct') {
        this.pos += 1;
        this.primary(kind);
        this.intervalQualifier(false);
        return undefined;
      }
      if ((word === 'DATE' || word === 'TIME' || word === 'TIMESTAMP') && this.peek(1).type === 'string') {
        this.pos += 2;
        return undefined;
      }
      // TIME WITH TIME ZONE '…', TIMESTAMP(3) WITHOUT TIME ZONE '…'
      if (word === 'TIME' || word === 'TIMESTAMP') {
        const length = this.timeLiteralLength();
        if (length > 0) {
          this.pos += length;
          return undefined;
        }
      }
      // T-SQL 타입의 정적 메서드 / 속성: geometry::STGeomFromText('…', 0), hierarchyid::GetRoot()
      // (tableHint 는 SQL Server 계열만 켠다) 타입 이름과 :: 를 넘기면 뒤는 함수 호출로 읽힌다
      if (this.dialect.has('tableHint') && this.isSym('::', 1) && this.peek(2).type === 'word') {
        this.pos += 2;
        return this.primary(kind);
      }
      // UUID '…', TIMETZ '…', point '(1,2)', pg_catalog.int4 '1'
      const typed = this.typedLiteralLength(word);
      if (typed > 0) {
        this.pos += typed;
        return undefined;
      }
      // 함수 이름은 예약어여도 된다(left(…), replace(…), if(…))
      if (this.isSym('(', 1)) {
        this.pos += 2;
        this.functionCall(word);
        return undefined;
      }
    }
    const parts = this.qname(kind);
    if (!parts) throw this.fail('expression');
    if (this.isSym('.') && this.isSym('*', 1)) {
      this.pos += 2;
      return undefined;
    }
    if (this.sym('(')) {
      // schema.function(…)
      this.functionCall(parts[parts.length - 1]!.toUpperCase());
      return undefined;
    }
    return parts[parts.length - 1];
  }

  /* ---------- 문법 확장용 ---------- */

  private api(): GrammarApi {
    return {
      kw: (...words) => this.kw(...words),
      need: (...words) => this.need(...words),
      sym: (text) => this.sym(text),
      needSym: (text) => this.needSym(text),
      table: () => this.tablePrimary(),
      tableRefs: () => this.tableRefs(),
      column: () => {
        if (!this.qname('column')) throw this.fail('column name');
      },
      expression: () => {
        this.expression();
      },
      expressionList: () => this.expressionList(),
      query: () => {
        this.query();
      },
      newName: () => {
        this.newName();
      },
      skipRest: () => this.skipRest(),
      has: (feature) => this.dialect.has(feature),
    };
  }
}
