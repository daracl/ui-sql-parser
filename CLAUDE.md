<!-- managed by ui-common-harness (생성일 2026-12-21). 이 파일은 ui-common-harness 의 템플릿(templates/CLAUDE.project.md.tpl) 형식을 따라 작성되었습니다. 프로젝트 고유 내용은 맨 아래 "프로젝트 고유 지침" 구역에만 추가하세요. 하네스를 다시 적용(--update)하면 그 구역 위쪽은 갱신됩니다. -->
# CLAUDE.md

이 파일은 Claude Code 가 `@daracl/sql-parser` 에서 작업할 때 따르는 지침이다.

## 응답 언어 · 스타일

- 모든 응답과 코드 주석은 한국어로 작성한다. 코드, 변수명, API 명칭, 에러 메시지 원문은 그대로 둔다.
- 간결하게 답하고, 변경 후에는 **무엇을 어떻게 검증했는지**를 함께 알린다. 검증하지 못한 것은 못 했다고 적는다.
- 커밋 · 푸시 · 파일 삭제 · 배포는 사용자가 요청할 때만 한다.

## 프로젝트 개요

- 패키지 `@daracl/sql-parser` v0.1.3 · 빌드 vite(라이브러리 모드) + tsc 선언 · 패키지 관리자 pnpm
- 디렉터리: `src/`, `test/`, `scripts/`, `example/`(비어 있음), `dist/`(생성물)
- 같은 Daracl 프로젝트 의존: `@daracl/lint-config`(dev, 레지스트리 버전). 런타임 의존성은 없다
- git: 이 폴더는 **독립된 저장소**다. 현재 브랜치와 작업 상태는 실행 시 확인한다.

## 명령어

| 명령 | 내용 |
| --- | --- |
| `pnpm run dev` | 개발 서버 (장시간 실행, `example/index.html` 을 연다) |
| `pnpm run build` | 배포용 전체 빌드 (`scripts/build.mjs`) |
| `pnpm run build:tsc` | 타입 선언(.d.ts) 생성 |
| `pnpm run test` | 단위 테스트 (jest + ts-jest, node 환경) |
| `pnpm run lint` | 린트 (`lint:fix` 는 자동 수정) |
| `pnpm run typecheck` | 타입 체크 |

- `build` 는 `dist/` 를 **지우고** ES/CJS → UMD(각각 min / unmin) → 선언 파일 → `tsc-alias` 순서로 다시 만든다. 검증 목적이면 임시 사본에서 실행한다(공통 규칙 5).
- 테스트 하나만: `pnpm exec jest test/complete.test.ts -t "insert"`.
- `prepublishOnly` 가 `build` 를 부른다. 배포는 하지 않는다.

## 코드 스타일

- 포맷 설정(`eslint.config.mjs` → `@daracl/lint-config`): **작은따옴표 · 세미콜론 있음 · trailing comma always-multiline · 화살표 함수 괄호 항상 · 들여쓰기 2칸**. prettier 는 쓰지 않는다. 포맷은 `pnpm run lint` 로 확인하고, 이 프로젝트의 설정을 따른다 (Daracl 프로젝트마다 설정이 다르다).
- 줄 길이 제한이 없다. 기존 코드처럼 긴 한 줄 식을 임의로 줄바꿈하지 않는다.
- 작업과 관계없는 파일을 재포맷하지 않는다. 기존 파일의 줄바꿈(LF/CRLF)을 유지한다.
- 이 프로젝트에는 수동 / 시각 테스트 페이지가 없다(`example/` 은 비어 있다). 동작 확인은 `test/` 의 jest 테스트로 한다.

## 코드 규칙 (TypeScript · JavaScript, ui-grid 기준)

전체 규칙은 `../ui-common-harness/standards/CODING-STANDARDS.md`, 설정 기준은 `CONFIG-STANDARDS.md`. 이 프로젝트가 기준에서 얼마나 벗어나 있는지는 `node ../ui-common-harness/scripts/check-standards.mjs ui-sql-parser` 로 본다. **기준에 맞추려고 기존 코드를 일괄 변환하지 않는다** — 요청 범위 안에서, 주변 코드에 맞춘다.

- **필수**: `@ts-ignore` · `@ts-nocheck` · `@ts-expect-error` 와 `var` 를 쓰지 않는다. `tsconfig` 는 `strict: true`. 커밋하는 vite 설정에 활성 `visualizer` 를 두지 않는다.
- **필수**: 공개 계약(export 이름, 함수 시그니처, 옵션 키, 결과 객체의 속성, `SqlFeature` 이름, 방언 id · 별칭, `window.Daracl.sqlParser` 전역 이름, `exports` 경로)을 바꾸기 전에 사용자에게 알린다.
- **권장 (새로 쓰거나 수정하는 코드)**: named export 만 쓰고 공개 API 는 `src/index.ts` 에서 모아 내보낸다(타입은 `export type`). 경로 별칭 `@/`, `@t/` 는 tsconfig · vite · jest 세 곳이 일치해야 한다.
- **권장**: `enum` 대신 문자열 유니온. 인터페이스에 `I` 접두사를 붙이지 않는다. 클래스 · 타입은 PascalCase, 함수 · 변수는 camelCase, 상수는 UPPER_SNAKE_CASE. 클래스는 접근 제한자를 명시하고 불변 필드는 `readonly`.
- **권장**: 새 코드에서 `any` 를 피한다. `console.log` 를 남기지 않는다(`src/` 는 `no-console` 경고).
- **주석**: 새 주석은 한국어, 공개 API 는 JSDoc.
- **JavaScript**: 새 소스는 TypeScript 로 쓴다. JS(`.mjs`)는 설정 · 빌드 스크립트에만 둔다.
- 기준 점검의 권장 항목(prettier 없음, `moduleResolution: bundler`, jest node 환경, `build:escjs` / `build:umd` 스크립트 없음)은 이 프로젝트의 도구 구성(pnpm · ESLint flat config · 단일 `build.mjs`)에서 나온 차이다. 요청 없이 기준 쪽으로 바꾸지 않는다.

## 스타일(SCSS)

- 이 프로젝트에는 SCSS 가 없다(DOM 을 다루지 않는 순수 로직 라이브러리다).

## 공통 규칙 (모든 Daracl UI 프로젝트)

1. **작업 전에** `git status`, `git log -3` 로 현재 상태를 확인한다. 원격 변경과 충돌한 상태(`<<<<<<<`)가 커밋되어 있을 수 있다.
2. **생성물은 직접 수정하지 않는다**: `dist/**`.
3. **의존성 설치(`pnpm install` 등)와 `package.json` 의 의존성 변경은 사용자 확인 후** 한다. 설치되지 않은 도구가 있으면 "검증하지 못함"으로 보고한다.
4. `file:` 로 연결된 의존(없음)은 배포 전에 버전 범위로 바꿔야 한다. 배포는 하지 않는다.
5. 빌드 검증은 가능하면 **임시 사본**에서 한다 (`node ../ui-common-harness/scripts/temp-build.mjs ui-sql-parser -- pnpm run build`). 이 프로젝트의 `dist` 와 작업 트리를 덮어쓰지 않는다.
6. 공개 API(함수, 옵션 이름, 결과 속성, 내보내기 경로)를 바꾸면 소비하는 앱이 깨진다. 이름을 바꾸기 전에 사용자에게 알린다.
7. 변경을 마친 뒤 `node ../ui-common-harness/scripts/audit.mjs ui-sql-parser` 로 점검할 수 있다.

하네스 폴더(`../ui-common-harness`)가 없는 환경에서는 5 · 7 을 건너뛰고 그 사실을 보고한다.

## 프로젝트 고유 지침

<!-- ui-common-harness:custom-start -->
스킬: `/verify`(변경 검증), `/add-dialect`(방언 추가 · 수정), `/add-grammar`(문법 · 문 · 기능 추가). 에이전트: `parser-reviewer`(변경 검토, 읽기 전용).

**배포는 CI 가 한다.** `master` 에 올라간 `package.json` 의 version 이 npm 에 없으면 `.github/workflows/publish-npm.yml` 이 검증(typecheck · lint · test) → 빌드 → npm 배포 → `v<version>` GitHub Release 를 만든다(설정 · 최초 배포는 `.github/NPM_PUBLISH.md`). 그래서 **version 을 올린 커밋의 push 가 곧 배포**다. version 은 사용자가 요청할 때만 바꾼다.

### 무엇을 하는 라이브러리인가

SQL 편집기 자동완성용 **방언 확장형 Lexer / 관대한 파서**다. AST 를 만들지 않고, 커서 자리에 올 수 있는 **키워드 · 이름 종류 · 보이는 테이블 / 별칭 / CTE** 만 모은다. 테이블 · 컬럼 목록 자체는 모른다(쓰는 쪽이 메타데이터로 채운다). 문법 구조와 방언 기능은 Java 판 `daracl-sql-parser` 를 따랐다.

### 구조

```
src/index.ts              공개 API 모음 + registerBuiltinDialects() 호출
src/index.umd.ts          UMD 진입점 (global.ts 를 함께 불러 window.Daracl.sqlParser 등록)
src/global.ts             브라우저 전역 등록
src/complete.ts           complete(sql, offset, options), parse(sql, options)
src/lexer/Lexer.ts        tokenize, unquote (방언 기능에 따라 인용 · 주석 · 문자열이 달라진다)
src/parser/Parser.ts      재귀 하강 파서 (문법 전체, 커서 후보 수집, GrammarApi)
src/parser/lenient.ts     문법 분석이 안 될 때의 토큰 기반 어림 + 커서 뒤 테이블 찾기
src/dialect/registry.ts   방언 등록 · 물려받기 해석 (기본 예약어 / 함수 / 자료형 / 시작 키워드)
src/dialect/builtin/*.ts  기본 방언 정의(방언 하나가 파일 하나: standard, h2, mysql, mariadb, postgresql, oracle, tibero, sqlserver, cubrid)
src/dialect/dialects.ts   기본 방언 목록(builtinDialects)과 registerBuiltinDialects()
src/util/statements.ts    splitStatements, statementAt (; · GO · 줄의 /)
src/types/index.ts        공개 타입 전부 (SqlFeature, CompletionResult, GrammarApi, SqlDialectDefinition …)
test/helpers.ts           at('select | from T', 방언) — `|` 가 커서
```

### `complete` 의 흐름

1. `statementAt` 으로 커서가 있는 문장만 고른다.
2. `tokenize` → 커서가 문자열 / 주석 / 파라미터 안이면 `inLiteral: true` 로 끝낸다.
3. 주석을 뺀 토큰을 커서 **앞 / 뒤** 로 나누고, 쓰고 있는 낱말은 `prefix` · `replaceStart` 로 떼어 낸다.
4. 커서 앞 토큰만 `Parser(before, dialect, true)` 로 읽는다. 성공하면 `scanAfterCaret` 로 커서 뒤의 FROM / JOIN 테이블을 범위에 더한다.
5. 문법 오류이거나 모르는 문이면 `lenientContext` / `lenientTables` 로 어림하고 `recovered: true` 를 준다.

### 파서를 고칠 때 알아야 할 것

- **커서는 토큰 목록 끝의 특별한 토큰(`CARET`)이다.** `kw()` / `at()` 은 커서를 만나면 그 키워드를 후보로 남기고 `false` 를 돌려준다. 선택 요소를 **차례로 확인하는 구조** 덕분에 커서 뒤에 올 수 있는 키워드가 모두 모인다. 그래서 `if (this.kw('A')) … ; if (this.kw('B')) …` 의 **호출 순서가 곧 문법 순서**다.
- `is()` · `isSym()` 은 후보를 남기지 않는다. 미리 보기만 할 때 `kw()` / `at()` 을 쓰면 엉뚱한 후보가 생긴다. 반대로 후보가 되어야 할 키워드를 `is()` 로 읽으면 자동완성에서 빠진다.
- 이름이 올 자리는 `qname(kind)` / `expectName(kind, qualifier)` 가 남긴다. 새로 짓는 이름(`create table 이름`)은 `newName()` 으로 읽어 후보를 주지 않는다.
- 종료 신호 세 가지: `CaretStop`(커서에서 더 읽을 수 없음, 정상), `UnknownRegion`(모르는 구간에서 커서 → 어림 분석), `SqlSyntaxError`(문법 오류). `fail()` 은 커서 자리면 `CaretStop` 을 만든다. 오류는 `throw this.fail('기대한 것')` 으로 던진다.
- 쿼리 블록마다 `pushScope()` / `popScope()`(try / finally)로 범위를 나눈다. 테이블은 `addTable()` 로만 넣는다(CTE 이름이면 `kind: 'cte'` 와 컬럼이 붙는다).
- 방언 차이는 **`this.dialect.has('기능')` 로만** 가른다. 방언 id 로 분기하지 않는다. 새 차이는 `SqlFeature` 를 더해서 표현한다.
- 키워드 후보의 순서는 `KEYWORD_PRIORITY`(작을수록 위, 없으면 5 / 5.5)와 남긴 순서로 정해진다. 새 절 키워드를 더하면 순서 테스트(`keywords[0]`, `indexOf` 비교)가 깨지는지 본다.
- 예약어(`reserved`)는 **별칭으로 읽지 않을 낱말**이다. 새 절 키워드가 테이블 / 컬럼 별칭으로 먹히면 그 방언의 `reserved` 에 더한다.
- `GrammarApi`(`api()`)는 방언의 `statements` 확장이 쓰는 **공개 계약**이다. 메소드를 지우거나 뜻을 바꾸지 않는다.
- `parse()` 는 같은 파서를 `caret = false` 로 돌린다. 문법을 느슨하게 / 엄격하게 바꾸면 `parse().valid` 결과도 바뀐다.
- 방언 등록은 모듈 전역 상태다(`registry.ts` 의 Map). 테스트에서 등록한 방언은 다른 테스트에도 남으므로 겹치지 않는 id 를 쓴다. 기본 방언은 `registerBuiltinDialects()` 가 한 번만 등록하고, 번들러가 지우지 않도록 `index.ts` / `global.ts` 에서 직접 부른다.

### 변경할 때 함께 고칠 곳

| 바꾼 것 | 함께 고친다 |
| --- | --- |
| 공개 함수 · 타입 | `src/index.ts`, UMD 전역에도 필요하면 `src/global.ts`, `README.md` |
| `SqlFeature` 추가 | `src/types/index.ts`(JSDoc 포함), 쓰는 곳(Lexer / Parser / statements), 켤 방언(`builtin/<id>.ts`), `README.md` 의 문법 기능 표, `test/grammar.test.ts` 또는 `test/dialect.test.ts` |
| 방언 추가 | `builtin/<id>.ts` 새 파일, `dialects.ts` 의 `builtinDialects` 목록, `README.md` 의 방언 표 · 첫머리 목록, `test/dialect.test.ts` 의 목록 테스트 |
| 문법(절 · 문) | `Parser.ts`, 어림 분석에도 필요하면 `lenient.ts` 의 `CLAUSES` / `TABLE_CLAUSES`, `README.md` 의 자리별 표 · 지원 범위, `test/complete.test.ts` |
| `GrammarApi` | `src/types/index.ts`, `Parser.api()`, `README.md` 의 `p` 메소드 목록 |

### 테스트 관례

- `test/complete.test.ts`: 자리별 자동완성(SELECT, DML, DDL). `test/dialect.test.ts`: 방언 차이, 렉서, 문장 나누기, `parse`, 방언 등록. `test/grammar.test.ts`: 방언별 문법(되는 SQL / 안 되는 SQL을 `parse` 로 함께 확인).
- 문법을 크게 고쳤으면 Java 판 `daracl-sql-formatter` / `daracl-sql-parser` 의 테스트 SQL(`src/test/resources`)로도 돌려 본다. 정상 SQL 은 모두 통과하고, 틀린 SQL 은 `;` 없이 이어 쓴 두 SELECT 1건 말고는 오류여야 한다(README "검증한 SQL").
- `at('select * from A a |', 'oracle')` 처럼 `|` 로 커서를 적는다. `kinds(result)` 는 이름 종류, `tableNames(result)` 는 `이름 별칭` 목록이다.
- describe / test 이름은 한국어로 쓴다. 문법을 고치면 **되는 자리와 안 되는 자리**(다른 방언에서는 후보가 없어야 함)를 함께 단언한다.
- 변경 뒤에는 `pnpm run test`, `pnpm run typecheck`, `pnpm run lint` 를 모두 돌린다(`/verify`).
<!-- ui-common-harness:custom-end -->
