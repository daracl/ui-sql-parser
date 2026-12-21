---
name: add-grammar
description: 파서가 읽는 문법(절, 문, 식, 렉서 규칙)이나 문법 기능(SqlFeature)을 추가 · 수정한다. "PIVOT 지원", "이 자리에서 자동완성이 안 나온다", "이 SQL 이 문법 오류로 나온다", "recovered 가 true 로 나온다" 같은 요청에 사용한다.
---

# 문법 추가 · 수정

`$ARGUMENTS` 는 대상 문법이나 재현 SQL 이다. 먼저 `CLAUDE.md` 의 "파서를 고칠 때 알아야 할 것" 을 읽는다.

## 1. 재현부터

고치기 전에 실패하는 테스트를 쓴다. 커서는 `|` 로 적는다 (`test/helpers.ts` 의 `at`).

```ts
const result = at('select * from A a pivot (|', 'oracle');
// result.names / result.keywords / result.tables / result.recovered 를 본다
```

- 후보가 **없다** → 그 자리의 키워드를 `is()` 로 읽었거나, 문법이 그 절을 모른다.
- 후보가 **엉뚱하다** → 미리 보기에 `kw()` / `at()` 을 써서 후보가 남았거나, `kw()` 호출 순서가 문법 순서와 다르다.
- `recovered: true` → 커서 앞에서 `SqlSyntaxError` 가 났거나 `skipRest()` 구간이다. `parse(sql)[0].error` 로 어디서 막히는지 본다.
- 별칭이 이상하다 → 절 키워드가 `reserved` 에 없어 별칭으로 읽혔다.

## 2. 어디를 고칠지

| 증상 / 요청 | 고칠 곳 |
| --- | --- |
| 인용 · 문자열 · 주석 · 변수 표기 | `src/lexer/Lexer.ts` (`dialect.has(...)` 로 가른다) |
| 문장 구분자 | `src/util/statements.ts` |
| 절 · 문 · 식 | `src/parser/Parser.ts` 의 해당 메소드 (`selectBlock`, `tablePrimary`, `join`, `insert`, `update`, `remove`, `merge`, `comparison`, `primary`, `functionCall` …) |
| 새 문(첫 낱말이 다름) | `Parser.statement()` 의 분기. 특정 DB 전용이면 방언의 `statements` 확장이 먼저다 |
| 문법 오류 뒤의 어림 결과 | `src/parser/lenient.ts` (`TABLE_CLAUSES`, `CLAUSES`, `lenientContext`) |
| 커서 **뒤** 의 테이블이 안 보임 | `lenient.ts` 의 `scanAfterCaret` |
| 후보 순서 | `Parser.ts` 의 `KEYWORD_PRIORITY` |

## 3. 작성 규칙

- 선택 요소는 `if (this.kw('A', 'B')) { … }` 를 **문법 순서대로** 늘어놓는다. 커서에서 각 `kw()` 가 차례로 후보를 남긴다.
- 꼭 와야 하면 `need()` / `needSym()`, 오류는 `throw this.fail('기대한 것')`. 직접 `new SqlSyntaxError` 를 만들지 않는다(커서 자리 처리가 빠진다).
- 이름 자리: 테이블은 `tablePrimary()` 나 `qname('table')` + `addTable()`, 컬럼은 `qname('column')`, 식은 `expression(kind)`, 새 이름은 `newName()`.
- 서브쿼리 · 쿼리 블록은 `pushScope()` … `finally { popScope() }` 로 감싼다.
- 방언마다 다르면 `this.dialect.has('기능')` 로 감싼다. 방언 id 로 분기하지 않는다.
- 자세히 읽지 않을 구간은 `skipParens()` / `skipRest()` 로 건너뛴다. 그 안의 커서는 어림 분석으로 넘어간다는 점을 `README.md` 의 "지원 범위와 한계" 에 적는다.
- 한 번 쓰고 마는 헬퍼를 늘리지 않는다. 기존 메소드(`columnList`, `assignments`, `valueRows`, `expressionList`, `orderList`)를 먼저 찾는다.

## 4. 새 `SqlFeature` 가 필요할 때

1. `src/types/index.ts` 의 `SqlFeature` 유니온에 **JSDoc 한 줄과 함께** 더한다 (lexer / parser 구역을 맞춘다). 이름은 공개 계약이므로 사용자에게 알린다.
2. Lexer / Parser 에서 `dialect.has('새기능')` 로 쓴다.
3. `src/dialect/builtin/<id>.ts` 에서 해당 방언에 켠다. 필요하면 `reserved` 도 더한다.
4. `README.md` 의 "문법 기능(`SqlFeature`)" 표에 더한다.

## 5. 테스트

- 자리별 결과는 `test/complete.test.ts`, 방언 차이 · 렉서 · `parse` 는 `test/dialect.test.ts`.
- **되는 자리**와 **안 되는 자리**(기능이 없는 방언에서는 후보 없음 / 문법 오류)를 함께 단언한다.
- 문법을 느슨하게 했다면 `parse(...)[0].valid` 가 바뀌는 SQL 이 없는지, 엄격하게 했다면 기존에 읽던 SQL 이 `recovered` 로 떨어지지 않는지 본다.
- `README.md` 의 "자리별 결과 예" 표에 해당하는 자리를 바꿨다면 표도 고친다.

## 6. 검증 · 보고

`/verify` 를 실행한다. 보고에는 재현 SQL, 원인, 고친 메소드, 영향받는 방언, 일부러 지원하지 않은 범위를 적는다. 공개 계약(`SqlFeature`, `GrammarApi`, 결과 속성)을 바꿨다면 맨 위에 따로 적는다.
