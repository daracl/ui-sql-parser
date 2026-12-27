import type { SqlDialect, SqlDialectDefinition, SqlFeature, StatementParser } from '@t/index';

/** 모든 방언이 함께 쓰는 예약어(식별자 / 별칭으로 읽지 않는다) */
const BASE_RESERVED = [
  'SELECT',
  'FROM',
  'WHERE',
  'GROUP',
  'HAVING',
  'ORDER',
  'BY',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'ALL',
  'DISTINCT',
  'AS',
  'ON',
  'USING',
  'JOIN',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'OUTER',
  'CROSS',
  'NATURAL',
  'AND',
  'OR',
  'NOT',
  'IN',
  'IS',
  'NULL',
  'LIKE',
  'BETWEEN',
  'EXISTS',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'INSERT',
  'INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE',
  'MERGE',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'TABLE',
  'WITH',
  'LIMIT',
  'OFFSET',
  'FETCH',
  'FOR',
  'WINDOW',
  'RETURNING',
  'DEFAULT',
  'ASC',
  'DESC',
  'UNIQUE',
  'PRIMARY',
  'FOREIGN',
  'REFERENCES',
  'CONSTRAINT',
  'CHECK',
  'GRANT',
  'REVOKE',
  'TO',
];

const BASE_FUNCTIONS = [
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'COALESCE',
  'NULLIF',
  'CAST',
  'UPPER',
  'LOWER',
  'TRIM',
  'LTRIM',
  'RTRIM',
  'SUBSTRING',
  'LENGTH',
  'REPLACE',
  'CONCAT',
  'ROUND',
  'ABS',
  'MOD',
  'FLOOR',
  'CEIL',
  'POWER',
  'SQRT',
  'ROW_NUMBER',
  'RANK',
  'DENSE_RANK',
  'LAG',
  'LEAD',
  'FIRST_VALUE',
  'LAST_VALUE',
  'CURRENT_DATE',
  'CURRENT_TIME',
  'CURRENT_TIMESTAMP',
  'EXTRACT',
];

const BASE_TYPES = ['INT', 'INTEGER', 'BIGINT', 'SMALLINT', 'DECIMAL', 'NUMERIC', 'FLOAT', 'DOUBLE', 'CHAR', 'VARCHAR', 'DATE', 'TIME', 'TIMESTAMP', 'BOOLEAN'];

const BASE_START = ['SELECT', 'INSERT INTO', 'UPDATE', 'DELETE FROM', 'WITH', 'CREATE TABLE', 'CREATE VIEW', 'CREATE INDEX', 'ALTER TABLE', 'DROP TABLE', 'TRUNCATE TABLE', 'COMMIT', 'ROLLBACK'];

const definitions = new Map<string, SqlDialectDefinition>();
const aliases = new Map<string, string>();
const resolved = new Map<string, SqlDialect>();

const key = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, '');

/** 방언 정의를 만든다(타입 확인용. 값은 그대로 돌려준다) */
export function defineDialect(definition: SqlDialectDefinition): SqlDialectDefinition {
  return definition;
}

/**
 * 방언을 등록한다. 같은 id 를 다시 등록하면 바꾼다.
 * 새 DB 는 `registerDialect({ id: 'informix', extends: 'standard', features: { fetchFirst: true } })` 처럼 다른 부분만 적는다.
 */
export function registerDialect(definition: SqlDialectDefinition): void {
  const id = key(definition.id);
  definitions.set(id, { ...definition, id });
  aliases.set(id, id);
  (definition.aliases ?? []).forEach((alias) => aliases.set(key(alias), id));
  // 이 방언을 물려받은 방언도 다시 만들게 한다
  resolved.clear();
}

function resolve(id: string, seen: string[] = []): SqlDialect {
  const cached = resolved.get(id);
  if (cached) return cached;
  const definition = definitions.get(id);
  if (!definition) throw new Error(`unknown SQL dialect: ${id}`);
  if (seen.includes(id)) throw new Error(`SQL dialect extends itself: ${[...seen, id].join(' > ')}`);

  const parentId = definition.extends ? key(definition.extends) : id === 'standard' ? undefined : 'standard';
  const parent = parentId ? resolve(aliases.get(parentId) ?? parentId, [...seen, id]) : undefined;

  const features = new Set<SqlFeature>(parent?.features);
  Object.entries(definition.features ?? {}).forEach(([name, on]) => {
    if (on) features.add(name as SqlFeature);
    else features.delete(name as SqlFeature);
  });
  const reserved = new Set<string>(parent ? parent.reserved : BASE_RESERVED);
  (definition.reserved ?? []).forEach((word) => reserved.add(word.toUpperCase()));
  (definition.nonReserved ?? []).forEach((word) => reserved.delete(word.toUpperCase()));
  const merge = (base: readonly string[], more: string[] | undefined) => [...new Set([...base, ...(more ?? []).map((item) => item.toUpperCase())])];
  const statements: Record<string, StatementParser> = { ...parent?.statements };
  Object.entries(definition.statements ?? {}).forEach(([word, parser]) => {
    statements[word.toUpperCase()] = parser;
  });

  const dialect: SqlDialect = {
    id,
    name: definition.name ?? id,
    features,
    reserved,
    functions: merge(parent ? parent.functions : BASE_FUNCTIONS, definition.functions),
    dataTypes: merge(parent ? parent.dataTypes : BASE_TYPES, definition.dataTypes),
    startKeywords: merge(parent ? parent.startKeywords : BASE_START, definition.startKeywords),
    statements,
    has: (feature) => features.has(feature),
  };
  resolved.set(id, dialect);
  return dialect;
}

/** 방언을 찾는다(id, 별칭, DB 종류 이름. 대소문자 / 공백 / - _ 무시). 없으면 standard */
export function getDialect(name?: string | null): SqlDialect {
  const id = name ? aliases.get(key(name)) : undefined;
  return resolve(id ?? 'standard');
}

/** 등록된 방언인지 */
export function hasDialect(name: string): boolean {
  return aliases.has(key(name));
}

/** 등록된 방언 id */
export function dialectIds(): string[] {
  return [...definitions.keys()];
}
