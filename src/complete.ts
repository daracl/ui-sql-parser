import type { CompleteOptions, CompletionResult, CteRef, SqlDialect, TableRef, Token } from '@t/index';
import type { Scope } from '@/parser/Parser';
import { getDialect } from '@/dialect/registry';
import { tokenize, unquote } from '@/lexer/Lexer';
import { lenientContext, lenientTables, scanAfterCaret } from '@/parser/lenient';
import { Parser, SqlSyntaxError } from '@/parser/Parser';
import { splitStatements, statementAt } from '@/util/statements';

function visibleTables(scope: Scope | undefined): { tables: TableRef[]; ctes: CteRef[] } {
  const tables: TableRef[] = [];
  const ctes: CteRef[] = [];
  for (let current = scope; current; current = current.parent) {
    tables.push(...current.tables);
    ctes.push(...current.ctes);
  }
  return { tables, ctes };
}

/**
 * 커서 자리에 올 수 있는 것을 알아낸다.
 * @param sql 편집기의 전체 SQL(여러 문장이어도 된다)
 * @param offset 커서 위치(0 부터)
 */
export function complete(sql: string, offset: number, options: CompleteOptions = {}): CompletionResult {
  const dialect = getDialect(options.dialect);
  const caret = Math.max(0, Math.min(offset, sql.length));
  const statement = statementAt(sql, caret, dialect);
  const at = caret - statement.start;
  const all = tokenize(statement.text, dialect);
  const result: CompletionResult = { dialect: dialect.id, names: [], keywords: [], tables: [], ctes: [], prefix: '', replaceStart: caret, inLiteral: false, recovered: false };

  // 문자열 / 주석 안에서는 후보를 주지 않는다
  const literal = all.find((token) => (token.type === 'string' || token.type === 'comment' || token.type === 'param') && token.start < at && (at < token.end || (at === token.end && (token.unterminated || (token.type === 'comment' && token.text.startsWith('--'))))));
  if (literal) return { ...result, inLiteral: true };

  const tokens = all.filter((token) => token.type !== 'comment');
  const before: Token[] = [];
  const after: Token[] = [];
  tokens.forEach((token) => {
    if (token.end <= at) before.push(token);
    else if (token.start >= at) after.push(token);
    else if (token.type === 'word' || token.type === 'quoted') {
      // 커서가 낱말 가운데 있다: 앞부분이 쓰고 있는 낱말이다
      result.prefix = token.type === 'quoted' ? token.text.slice(1, at - token.start) : token.text.slice(0, at - token.start);
      result.replaceStart = statement.start + token.start + (token.type === 'quoted' ? 1 : 0);
    }
  });
  // 커서가 낱말 바로 뒤에 붙어 있다: 그 낱말을 쓰고 있는 중이다
  const last = before[before.length - 1];
  if (result.prefix === '' && last && last.end === at && (last.type === 'word' || (last.type === 'quoted' && last.unterminated))) {
    before.pop();
    result.prefix = last.type === 'quoted' ? unquote(last.text) : last.text;
    result.replaceStart = statement.start + last.start + (last.type === 'quoted' ? 1 : 0);
  }

  const parser = new Parser(before, dialect, true);
  const error = parser.run();
  if (parser.reached && error === null) {
    if (parser.caretScope) scanAfterCaret(after, parser.caretScope, dialect);
    return { ...result, names: parser.names, keywords: parser.keywords, ...visibleTables(parser.caretScope) };
  }
  // 커서 앞에 문법 오류가 있거나 모르는 문이다 → 토큰만 보고 어림한다
  const context = lenientContext(before, dialect);
  return { ...result, ...context, tables: lenientTables(tokens, dialect), recovered: true };
}

export interface ParseResult {
  /** 문법에 맞는지 */
  valid: boolean;
  /** 맞지 않을 때의 설명과 위치 */
  error?: { message: string; offset: number };
  /** 문에 쓴 테이블(서브쿼리 포함, 나온 순서) */
  tables: TableRef[];
}

/** 닫히지 않은 문자열 / 주석 / 인용 식별자. 문법 오류보다 앞에 있으면 그것을 오류로 본다 */
function lexicalError(all: Token[], error: SqlSyntaxError | 'unknown' | null): SqlSyntaxError | 'unknown' | null {
  const open = all.find((token) => token.unterminated);
  if (!open || (error instanceof SqlSyntaxError && error.offset < open.start)) return error;
  const what = open.type === 'comment' ? 'comment' : open.type === 'quoted' ? 'quoted identifier' : open.type === 'param' ? 'parameter' : 'string';
  return new SqlSyntaxError(`unterminated ${what}`, open.start);
}

/** 문장 하나를 읽는다. ; 없이 이어 쓴 문이 있으면 문마다 결과를 낸다 */
function parseOne(text: string, start: number, dialect: SqlDialect): ParseResult[] {
  const all = tokenize(text, dialect);
  const tokens = all.filter((token) => token.type !== 'comment');
  const parser = new Parser(tokens, dialect, false);
  const error = lexicalError(all, parser.run());
  const bounds = [{ token: 0, tables: 0 }, ...parser.splits, { token: tokens.length, tables: parser.allTables.length }];
  const results: ParseResult[] = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const tables = parser.allTables.slice(bounds[i]!.tables, bounds[i + 1]!.tables).filter((table) => table.kind !== 'subquery');
    const last = i === bounds.length - 2;
    if (last && error instanceof SqlSyntaxError) {
      const fallback = tables.length > 0 ? tables : lenientTables(tokens.slice(bounds[i]!.token), dialect);
      results.push({ valid: false, error: { message: error.message, offset: start + error.offset }, tables: fallback });
    } else results.push({ valid: true, tables });
  }
  return results;
}

/** SQL 의 문장마다 문법을 확인하고 쓴 테이블을 찾는다. ; 없이 이어 쓴 문(select 1 select 2)도 나눈다 */
export function parse(sql: string, options: CompleteOptions = {}): ParseResult[] {
  const dialect = getDialect(options.dialect);
  return splitStatements(sql, dialect).flatMap((statement) => parseOne(statement.text, statement.start, dialect));
}
