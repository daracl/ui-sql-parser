import { registerDialect } from './registry';

/*
 * 기본 방언. 새 DB 는 같은 모양으로 registerDialect 를 부르면 바로 쓸 수 있다.
 * 기능 조합은 daracl-sql-parser(Java)의 SqlDialectType 을 따랐고, CUBRID / Tibero 는 여기서 더했다.
 */

let done = false;

/** 기본 방언을 등록한다(한 번만). 번들러가 지우지 않도록 index 에서 직접 부른다 */
export function registerBuiltinDialects(): void {
  if (done) return;
  done = true;

  /** ANSI SQL 에 가까운 기본값. 다른 방언이 물려받는다 */
  registerDialect({
    id: 'standard',
    name: 'Standard SQL',
    aliases: ['sql', 'ansi', 'generic'],
    features: { merge: true, fetchFirst: true, limitOffset: true, offsetRows: true },
  });

  registerDialect({
    id: 'h2',
    name: 'H2',
    extends: 'standard',
    features: {
      backtickIdentifier: true,
      top: true,
      mergeKey: true,
      doubleColonCast: true,
      ilike: true,
      regexpOperator: true,
      qualify: true,
      minus: true,
      dmlLimit: true,
      useStatement: true,
      showStatement: true,
    },
    reserved: ['MINUS', 'QUALIFY', 'TOP'],
    functions: ['IFNULL', 'NVL', 'NOW', 'DATEADD', 'DATEDIFF', 'FORMATDATETIME', 'PARSEDATETIME', 'GROUP_CONCAT', 'LISTAGG', 'SUBSTR', 'INSTR', 'TO_CHAR', 'TO_DATE'],
  });

  registerDialect({
    id: 'mysql',
    name: 'MySQL',
    // standard 를 물려받되 없는 기능은 끈다
    extends: 'standard',
    features: {
      merge: false,
      fetchFirst: false,
      offsetRows: false,
      backtickIdentifier: true,
      doubleQuoteString: true,
      backslashEscape: true,
      hashComment: true,
      atVariable: true,
      limitComma: true,
      onDuplicateKey: true,
      replaceInto: true,
      insertSet: true,
      regexpOperator: true,
      dmlLimit: true,
      dmlJoin: true,
      straightJoin: true,
      useStatement: true,
      showStatement: true,
    },
    reserved: ['DIV', 'XOR', 'REGEXP', 'RLIKE', 'STRAIGHT_JOIN'],
    // MySQL 은 FULL OUTER JOIN 이 없어 full 을 이름으로 쓸 수 있다
    nonReserved: ['FULL'],
    functions: ['IFNULL', 'IF', 'NOW', 'CURDATE', 'DATE_FORMAT', 'STR_TO_DATE', 'DATE_ADD', 'DATE_SUB', 'DATEDIFF', 'GROUP_CONCAT', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'CHAR_LENGTH', 'FIND_IN_SET', 'LAST_INSERT_ID', 'JSON_EXTRACT'],
    dataTypes: ['TINYINT', 'MEDIUMINT', 'DATETIME', 'TEXT', 'LONGTEXT', 'BLOB', 'JSON', 'ENUM'],
    startKeywords: ['REPLACE INTO', 'SHOW', 'USE', 'DESCRIBE', 'EXPLAIN'],
  });

  registerDialect({
    id: 'mariadb',
    name: 'MariaDB',
    extends: 'mysql',
    // MariaDB 10.5+ : DELETE / INSERT … RETURNING, 10.6+ : OFFSET … FETCH FIRST
    features: { returning: true, fetchFirst: true, offsetRows: true },
  });

  registerDialect({
    id: 'postgresql',
    name: 'PostgreSQL',
    extends: 'standard',
    aliases: ['postgres', 'pg', 'pgsql'],
    features: {
      dollarQuotedString: true,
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

  registerDialect({
    id: 'oracle',
    name: 'Oracle',
    extends: 'standard',
    features: {
      limitOffset: false,
      qQuoteString: true,
      slashSeparator: true,
      returning: true,
      connectBy: true,
      minus: true,
      apply: true,
    },
    reserved: ['MINUS', 'CONNECT', 'START', 'PRIOR'],
    nonReserved: ['LIMIT', 'OFFSET', 'RETURNING'],
    functions: ['NVL', 'NVL2', 'DECODE', 'TO_CHAR', 'TO_DATE', 'TO_NUMBER', 'TO_TIMESTAMP', 'SYSDATE', 'SYSTIMESTAMP', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'TRUNC', 'ADD_MONTHS', 'MONTHS_BETWEEN', 'LAST_DAY', 'LISTAGG', 'ROWNUM', 'REGEXP_LIKE', 'REGEXP_REPLACE', 'REGEXP_SUBSTR'],
    dataTypes: ['NUMBER', 'VARCHAR2', 'NVARCHAR2', 'CLOB', 'BLOB', 'RAW'],
  });

  registerDialect({
    id: 'tibero',
    name: 'Tibero',
    // Tibero 는 Oracle 호환 문법이다
    extends: 'oracle',
  });

  registerDialect({
    id: 'sqlserver',
    name: 'SQL Server',
    extends: 'standard',
    aliases: ['mssql', 'sybase', 'jtds', 'microsoftsqlserver'],
    features: {
      limitOffset: false,
      bracketIdentifier: true,
      atVariable: true,
      goSeparator: true,
      top: true,
      outputClause: true,
      apply: true,
      dmlFrom: true,
      tableHint: true,
      useStatement: true,
    },
    reserved: ['TOP'],
    nonReserved: ['LIMIT', 'RETURNING'],
    functions: ['ISNULL', 'GETDATE', 'SYSDATETIME', 'DATEADD', 'DATEDIFF', 'DATEPART', 'CONVERT', 'FORMAT', 'LEN', 'CHARINDEX', 'STUFF', 'STRING_AGG', 'IIF', 'NEWID', 'SCOPE_IDENTITY', 'TRY_CAST', 'TRY_CONVERT'],
    dataTypes: ['NVARCHAR', 'NCHAR', 'DATETIME', 'DATETIME2', 'BIT', 'MONEY', 'UNIQUEIDENTIFIER', 'VARBINARY', 'TEXT', 'NTEXT'],
    startKeywords: ['EXEC', 'USE'],
  });

  registerDialect({
    id: 'cubrid',
    name: 'CUBRID',
    extends: 'standard',
    features: {
      backtickIdentifier: true,
      bracketIdentifier: true,
      limitComma: true,
      onDuplicateKey: true,
      replaceInto: true,
      connectBy: true,
      dmlLimit: true,
      showStatement: true,
    },
    reserved: ['CONNECT', 'START', 'PRIOR', 'DIFFERENCE'],
    functions: ['NVL', 'NVL2', 'DECODE', 'IFNULL', 'IF', 'TO_CHAR', 'TO_DATE', 'TO_NUMBER', 'SYSDATE', 'SYSDATETIME', 'SUBSTR', 'INSTR', 'LPAD', 'RPAD', 'GROUP_CONCAT', 'DATE_FORMAT', 'ADD_MONTHS', 'ROWNUM'],
    dataTypes: ['STRING', 'DATETIME', 'CLOB', 'BLOB', 'BIT'],
    startKeywords: ['REPLACE INTO', 'SHOW'],
  });
}
