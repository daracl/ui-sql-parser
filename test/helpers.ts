import type { CompletionResult } from '../src/index';
import { complete } from '../src/index';

/** `|` 가 커서인 SQL 을 분석한다 */
export function at(sql: string, dialect?: string): CompletionResult {
  const offset = sql.indexOf('|');
  return complete(sql.replace('|', ''), offset, { dialect });
}

export const kinds = (result: CompletionResult) => result.names.map((item) => item.kind);
export const tableNames = (result: CompletionResult) => result.tables.map((item) => (item.alias ? `${item.name} ${item.alias}` : item.name));
