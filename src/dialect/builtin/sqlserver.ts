import { defineDialect } from '../registry';

export const sqlserver = defineDialect({
  id: 'sqlserver',
  name: 'SQL Server',
  extends: 'standard',
  aliases: ['mssql', 'sybase', 'jtds', 'microsoftsqlserver'],
  features: {
    // standard 의 [1, 2] / {1, 2} 값 문법 중 이 DB 에 없는 것은 끈다
    arraySyntax: false,
    collectionLiteral: false,
    limitOffset: false,
    bracketIdentifier: true,
    atVariable: true,
    goSeparator: true,
    nestedComment: true,
    hashIdentifier: true,
    top: true,
    outputClause: true,
    apply: true,
    dmlFrom: true,
    tableHint: true,
    useStatement: true,
  },
  // OPTION (…) 쿼리 힌트, OUTPUT 절의 앞 낱말을 별칭으로 읽지 않는다
  reserved: ['TOP', 'OPTION', 'OUTPUT'],
  nonReserved: ['LIMIT', 'RETURNING'],
  functions: ['ISNULL', 'GETDATE', 'SYSDATETIME', 'DATEADD', 'DATEDIFF', 'DATEPART', 'CONVERT', 'FORMAT', 'LEN', 'CHARINDEX', 'STUFF', 'STRING_AGG', 'IIF', 'NEWID', 'SCOPE_IDENTITY', 'TRY_CAST', 'TRY_CONVERT'],
  dataTypes: ['NVARCHAR', 'NCHAR', 'DATETIME', 'DATETIME2', 'BIT', 'MONEY', 'UNIQUEIDENTIFIER', 'VARBINARY', 'TEXT', 'NTEXT'],
  startKeywords: ['EXEC', 'USE'],
});
