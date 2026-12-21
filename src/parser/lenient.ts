import type { NameExpectation, SqlDialect, TableRef, Token } from '@t/index';
import type { Scope } from './Parser';
import { unquote } from '@/lexer/Lexer';
import { Parser } from './Parser';

const TABLE_CLAUSES = new Set(['FROM', 'JOIN', 'UPDATE', 'INTO', 'TABLE', 'USING']);
const SET_OPERATORS = new Set(['UNION', 'INTERSECT', 'EXCEPT', 'MINUS']);
const CLAUSES = new Set(['SELECT', 'FROM', 'JOIN', 'ON', 'WHERE', 'AND', 'OR', 'HAVING', 'BY', 'SET', 'UPDATE', 'INTO', 'VALUES', 'WHEN', 'THEN', 'ELSE', 'TABLE']);

const isName = (token: Token | undefined, dialect: SqlDialect) => !!token && (token.type === 'quoted' || (token.type === 'word' && !dialect.reserved.has(token.upper)));
const isSym = (token: Token | undefined, text: string) => !!token && (token.type === 'punct' || token.type === 'operator') && token.text === text;

/** index 의 토큰부터 `이름[.이름] [AS] [별칭]` 을 읽는다 */
function readTable(tokens: Token[], index: number, dialect: SqlDialect): { table: TableRef; next: number } | null {
  let i = index;
  if (!isName(tokens[i], dialect)) return null;
  const parts = [unquote(tokens[i]!.text)];
  i += 1;
  while (isSym(tokens[i], '.') && tokens[i + 1] && (tokens[i + 1]!.type === 'word' || tokens[i + 1]!.type === 'quoted')) {
    parts.push(unquote(tokens[i + 1]!.text));
    i += 2;
  }
  // 이름( 는 함수다
  if (isSym(tokens[i], '(')) return null;
  let alias: string | undefined;
  if (tokens[i]?.type === 'word' && tokens[i]!.upper === 'AS' && isName(tokens[i + 1], dialect)) {
    alias = unquote(tokens[i + 1]!.text);
    i += 2;
  } else if (isName(tokens[i], dialect)) {
    alias = unquote(tokens[i]!.text);
    i += 1;
  }
  return { table: { kind: 'table', schema: parts.length > 1 ? parts[parts.length - 2] : undefined, name: parts[parts.length - 1]!, alias }, next: i };
}

function addUnique(list: TableRef[], table: TableRef) {
  const same = (a?: string, b?: string) => (a ?? '').toUpperCase() === (b ?? '').toUpperCase();
  if (!list.some((item) => same(item.name, table.name) && same(item.schema, table.schema) && same(item.alias, table.alias))) list.push(table);
}

/** 토큰만 보고 테이블을 찾는다(문법 분석이 안 될 때) */
export function lenientTables(tokens: Token[], dialect: SqlDialect): TableRef[] {
  const tables: TableRef[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (token.type !== 'word' || !TABLE_CLAUSES.has(token.upper) || token.upper === 'USING') continue;
    let next = i + 1;
    for (;;) {
      const read = readTable(tokens, next, dialect);
      if (!read) break;
      addUnique(tables, read.table);
      next = read.next;
      if (token.upper !== 'FROM' || !isSym(tokens[next], ',')) break;
      next += 1;
    }
  }
  return tables;
}

/** index 의 여는 괄호와 짝이 맞는 닫는 괄호의 위치(없으면 -1) */
function closeOf(tokens: Token[], index: number): number {
  let depth = 0;
  for (let i = index; i < tokens.length; i += 1) {
    if (isSym(tokens[i], '(')) depth += 1;
    else if (isSym(tokens[i], ')')) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** index 의 여는 괄호부터 `(이름, …)` 를 읽는다. 이름 목록이 아니면 null */
function readNames(tokens: Token[], index: number, dialect: SqlDialect): { names: string[]; next: number } | null {
  if (!isSym(tokens[index], '(')) return null;
  const names: string[] = [];
  let i = index + 1;
  for (;;) {
    if (!isName(tokens[i], dialect)) return null;
    names.push(unquote(tokens[i]!.text));
    i += 1;
    if (isSym(tokens[i], ')')) return { names, next: i + 1 };
    if (!isSym(tokens[i], ',')) return null;
    i += 1;
  }
}

/** index 의 토큰부터 `(서브쿼리) [AS] 별칭 [(컬럼, …)]` 를 읽는다. 서브쿼리가 내보내는 컬럼도 알아낸다 */
function readDerived(tokens: Token[], index: number, dialect: SqlDialect): { table: TableRef; next: number } | null {
  if (!isSym(tokens[index], '(')) return null;
  const close = closeOf(tokens, index);
  if (close < 0) return null;
  const inner = new Parser(tokens.slice(index + 1, close), dialect, false);
  inner.run();
  let next = close + 1;
  if (tokens[next]?.type === 'word' && tokens[next]!.upper === 'AS') next += 1;
  if (!isName(tokens[next], dialect)) return null;
  const alias = unquote(tokens[next]!.text);
  // 별칭 뒤의 컬럼 이름이 서브쿼리 / VALUES 의 컬럼 이름을 바꾼다
  const renamed = readNames(tokens, next + 1, dialect);
  return { table: { kind: 'subquery', name: '', alias, columns: renamed ? renamed.names : inner.output }, next: renamed ? renamed.next : next + 1 };
}

/** 이름이 범위에서 보이는 CTE 면 CTE 로 바꾼다(컬럼을 안다) */
function withCte(table: TableRef, from: Scope): TableRef {
  if (table.kind !== 'table' || table.schema) return table;
  for (let scope: Scope | undefined = from; scope; scope = scope.parent) {
    const cte = scope.ctes.find((item) => item.name.toUpperCase() === table.name.toUpperCase());
    if (cte) return { kind: 'cte', name: table.name, alias: table.alias, columns: cte.columns };
  }
  return table;
}

/**
 * 커서 뒤의 토큰에서 FROM / JOIN 의 테이블을 찾아 범위에 넣는다(`select | from T` 처럼 커서 뒤에 FROM 이 있는 경우).
 * 괄호를 빠져나가면 바깥 범위로 옮기고, 안쪽 괄호(다른 서브쿼리)는 보지 않는다.
 */
export function scanAfterCaret(after: Token[], caretScope: Scope, dialect: SqlDialect): void {
  let scope: Scope | undefined = caretScope;
  let depth = 0;
  /** 집합 연산 뒤는 다른 쿼리 블록이다 */
  let blocked = false;
  for (let i = 0; i < after.length && scope; i += 1) {
    const token = after[i]!;
    if (isSym(token, '(')) depth += 1;
    else if (isSym(token, ')')) {
      if (depth > 0) depth -= 1;
      else {
        scope = scope.parent;
        blocked = false;
      }
    } else if (depth === 0 && token.type === 'word') {
      if (SET_OPERATORS.has(token.upper)) blocked = true;
      else if (!blocked && (token.upper === 'FROM' || token.upper === 'JOIN')) {
        let next = i + 1;
        for (;;) {
          const read = readTable(after, next, dialect) ?? readDerived(after, next, dialect);
          if (!read) break;
          addUnique(scope.tables, withCte(read.table, scope));
          next = read.next;
          if (token.upper !== 'FROM' || !isSym(after[next], ',')) break;
          next += 1;
        }
        // 읽은 테이블 / 서브쿼리는 다시 보지 않는다
        i = next - 1;
      }
    }
  }
}

/** 커서 앞의 `이름.` 한정자 */
function qualifierOf(before: Token[]): string[] {
  const parts: string[] = [];
  let i = before.length - 1;
  while (i >= 1 && isSym(before[i], '.') && (before[i - 1]!.type === 'word' || before[i - 1]!.type === 'quoted')) {
    parts.unshift(unquote(before[i - 1]!.text));
    i -= 2;
  }
  return parts;
}

/**
 * 토큰만 보고 커서 자리를 어림한다(문법 분석이 안 될 때).
 * 커서 앞의 마지막 절 키워드(닫힌 괄호 안은 건너뛴다)로 테이블 / 컬럼 / 키워드 자리를 가른다.
 */
export function lenientContext(before: Token[], dialect: SqlDialect): { names: NameExpectation[]; keywords: string[] } {
  if (before.length === 0) return { names: [], keywords: [...dialect.startKeywords] };
  let depth = 0;
  let at = -1;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    const token = before[i]!;
    if (isSym(token, ')')) depth += 1;
    else if (isSym(token, '(')) depth = Math.max(0, depth - 1);
    else if (depth === 0 && token.type === 'word' && CLAUSES.has(token.upper)) {
      at = i;
      break;
    }
  }
  const qualifier = qualifierOf(before);
  const clause = at < 0 ? '' : before[at]!.upper;
  const tail = before.slice(at + 1);
  const last = tail[tail.length - 1];
  const tableClause = TABLE_CLAUSES.has(clause) && clause !== 'USING';
  if (qualifier.length > 0) return { names: [{ kind: tableClause ? 'table' : 'column', qualifier }], keywords: [] };
  if (at < 0) return { names: [], keywords: [...dialect.startKeywords] };
  const open = !last || isSym(last, ',') || isSym(last, '(') || last.type === 'operator';
  if (tableClause) return open && !isSym(last, '(') ? { names: [{ kind: 'table', qualifier: [] }], keywords: [] } : { names: [], keywords: ['WHERE', 'JOIN', 'LEFT JOIN', 'ON', 'SET', 'VALUES', 'GROUP BY', 'ORDER BY'] };
  if (open) return { names: [{ kind: clause === 'VALUES' ? 'value' : 'column', qualifier: [] }], keywords: [] };
  return { names: [], keywords: ['AND', 'OR', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY'] };
}
