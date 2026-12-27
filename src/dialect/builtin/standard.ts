import { defineDialect } from '../registry';

/** ANSI SQL 에 가까운 기본값. 다른 방언이 물려받는다 */
export const standard = defineDialect({
  id: 'standard',
  name: 'Standard SQL',
  aliases: ['sql', 'ansi', 'generic'],
  // arraySyntax / collectionLiteral : [1, 2], 이름[n], {1, 2}, {'a': 1} 은 방언 정의가 없는 DB(ClickHouse, HSQLDB 등)도 쓴다.
  // [이름] 을 인용 식별자로 읽는 방언(bracketIdentifier)에서는 렉서가 먼저 읽어 영향이 없다
  features: { merge: true, fetchFirst: true, limitOffset: true, offsetRows: true, arraySyntax: true, collectionLiteral: true },
});
