---
name: add-dialect
description: 기본 SQL 방언을 추가하거나 기존 방언의 기능 조합 · 예약어 · 함수 · 시작 키워드를 고친다. "DB2 지원 추가", "Altibase 방언 넣어줘", "oracle 에서 LIMIT 가 나온다" 같은 요청에 사용한다.
---

# 방언 추가 · 수정

`$ARGUMENTS` 는 방언 이름(예: `db2`)이다. 기본 방언은 방언 하나가 파일 하나다: `src/dialect/builtin/<id>.ts` 가 `defineDialect({...})` 를 내보내고, `src/dialect/dialects.ts` 의 `builtinDialects` 목록이 그것을 등록한다. 파서를 고치지 않고 **기능 조합만으로** 끝내는 것이 기본이다.

## 1. 조사

1. `src/dialect/builtin/` 에서 가장 가까운 기존 방언을 찾는다 (물려받기: `mariadb ← mysql`, `tibero ← oracle`, 나머지는 `standard`).
2. `src/types/index.ts` 의 `SqlFeature` 목록에서 그 DB 가 쓰는 것 / 쓰지 않는 것을 고른다.
3. 근거를 확인한다. Java 판 `daracl-sql-parser` 의 `SqlDialectType` 이 있으면 그 조합을 따르고, 없으면 그 DB 의 문법을 아는 범위에서 정하되 **확실하지 않은 기능은 추측이라고 표시**해 사용자에게 묻는다.

## 2. 정의

```ts
// src/dialect/builtin/db2.ts
import { defineDialect } from '../registry';

export const db2 = defineDialect({
  id: 'db2',                       // 소문자. 공개 계약이다
  name: 'DB2',
  extends: 'standard',             // 생략하면 standard
  aliases: ['DB2 UDB'],            // DB 종류 문자열로도 찾게 한다 (대소문자 · 공백 · - _ 무시)
  features: { limitOffset: false, fetchFirst: true },   // 부모와 다른 것만. false 는 끄기
  reserved: ['CURRENT'],           // 별칭으로 읽으면 안 되는 낱말
  functions: ['VALUE', 'DAYS'],
  startKeywords: ['VALUES'],
});
```

- 기존 방언을 고칠 때는 그 방언의 `builtin/<id>.ts` 만 고친다.
- 새 방언은 `dialects.ts` 의 import 와 `builtinDialects` 목록에 더한다. 부모 방언보다 **뒤에** 둘 필요는 없지만(해석은 처음 쓸 때 한다) 읽기 쉽게 부모 다음에 둔다.
- 부모에 있는 기능을 다시 적지 않는다. 다른 부분만 적는다.
- 기능으로 켠 절 키워드(`LIMIT`, `MINUS`, `QUALIFY`, `TOP` …)가 테이블 별칭으로 읽히면 `reserved` 에 더한다. 기존 방언이 같은 기능에 어떤 낱말을 예약했는지 따라 한다.
- 그 DB 에만 있는 문은 `statements`(키는 문의 첫 낱말 대문자, 값은 `GrammarApi` 를 받는 함수)로 더한다. `statements` 로 안 되고 `SqlFeature` 가 새로 필요하면 `/add-grammar` 로 넘어간다.
- **방언 id 로 파서 안에서 분기하지 않는다.**

## 3. 테스트 (`test/dialect.test.ts`)

- `기본 방언 … 찾는다` 테스트의 id 목록과 별칭 확인에 더한다 (테스트 이름의 개수도 맞춘다).
- `방언마다 다른 문법` 에 그 방언에서 **나와야 하는 후보**와 **나오면 안 되는 후보**를 함께 단언한다.

```ts
expect(at('select * from A order by x |', 'db2').keywords).toContain('FETCH');
expect(at('select * from A order by x |', 'db2').keywords).not.toContain('LIMIT');
```

- 렉서 기능(인용 식별자, 문자열, 주석, 문장 구분자)을 바꿨다면 `tokenize` / `splitStatements` 단언을 더한다.

## 4. 문서 (`README.md`)

- 첫머리의 "기본 방언" 목록, "방언" 표(id · 다른 이름 · 물려받는 방언).
- 방언 개수를 적은 곳이 있으면 함께 고친다 (`package.json` 의 description 은 건드리지 않는다).

## 5. 검증 · 보고

`/verify` 를 실행한다. 보고에는 켠 / 끈 기능과 근거, 추측한 항목, 더한 테스트를 적는다. 기존 방언의 기능을 바꿨다면 **그 방언을 물려받는 방언에도 영향이 간다**는 점(예: `mysql` → `mariadb`, `oracle` → `tibero`)을 함께 알린다.
