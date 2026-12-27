import { defineDialect } from '../registry';

export const postgresql = defineDialect({
  id: 'postgresql',
  name: 'PostgreSQL',
  extends: 'standard',
  aliases: ['postgres', 'pg', 'pgsql'],
  features: {
    // standard 의 [1, 2] / {1, 2} 값 문법 중 이 DB 에 없는 것은 끈다
    collectionLiteral: false,
    dollarQuotedString: true,
    nestedComment: true,
    arraySyntax: true,
    questionOperator: true,
    returning: true,
    onConflict: true,
    doubleColonCast: true,
    ilike: true,
    dmlFrom: true,
    distinctOn: true,
    lateral: true,
    showStatement: true,
  },
  reserved: ['ILIKE', 'LATERAL'],
  functions: ['NOW', 'TO_CHAR', 'TO_DATE', 'TO_TIMESTAMP', 'TO_NUMBER', 'STRING_AGG', 'ARRAY_AGG', 'DATE_TRUNC', 'DATE_PART', 'AGE', 'SUBSTR', 'POSITION', 'LPAD', 'RPAD', 'GENERATE_SERIES', 'JSONB_BUILD_OBJECT', 'NEXTVAL', 'CURRVAL'],
  dataTypes: ['TEXT', 'SERIAL', 'BIGSERIAL', 'UUID', 'JSON', 'JSONB', 'BYTEA', 'TIMESTAMPTZ', 'INTERVAL'],
  startKeywords: ['EXPLAIN', 'SHOW'],
});
