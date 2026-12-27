import { defineDialect } from '../registry';

export const h2 = defineDialect({
  id: 'h2',
  name: 'H2',
  extends: 'standard',
  features: {
    // standard 의 [1, 2] / {1, 2} 값 문법 중 이 DB 에 없는 것은 끈다
    collectionLiteral: false,
    backtickIdentifier: true,
    dollarQuotedString: true,
    doubleSlashComment: true,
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
