# @daracl/sql-parser

SQL 편집기 자동완성을 위한 **방언 확장형 SQL Lexer / 관대한(tolerant) 파서**.
쓰는 중인(문법이 아직 맞지 않는) SQL 을 읽고, 커서 자리에 올 수 있는 것을 알려 준다.

- 런타임 의존성 없음. Vue / React / Svelte 에 종속되지 않고 브라우저와 Node 어디서나 쓴다
- AST 를 만들지 않는다(가볍다). 커서 자리의 **키워드 / 이름 종류 / 쓸 수 있는 테이블 · 별칭 · CTE** 만 모은다
- 기본 방언: Standard, H2, MySQL, MariaDB, Oracle, SQL Server, PostgreSQL, CUBRID, Tibero
- 새 DB 는 `registerDialect` 로 **문법 기능 조합만 적으면** 바로 쓸 수 있다
- 문법 구조와 방언 기능은 `daracl-sql-parser`(Java)를 따랐다

테이블 / 컬럼 **목록 자체는 이 라이브러리가 모른다.** 결과(`names`, `tables`)를 보고 쓰는 쪽이 자기 메타데이터에서 후보를 만든다.

## 설치

```bash
pnpm add @daracl/sql-parser
```

## 사용법

```ts
import { complete } from '@daracl/sql-parser';

const sql = 'select b. from TB_BOARD b join MENU m on m.id = b.id';
const result = complete(sql, 9, { dialect: 'oracle' });   // 9 = `b.` 바로 뒤

result.names;     // [{ kind: 'column', qualifier: ['b'] }]  → b 의 컬럼을 보여 준다
result.tables;    // [{ kind: 'table', name: 'TB_BOARD', alias: 'b' }, { kind: 'table', name: 'MENU', alias: 'm' }]
result.keywords;  // 이 자리에 올 수 있는 키워드(먼저 보여 줄 순서)
result.prefix;    // 쓰고 있는 낱말
```

### 결과 (`CompletionResult`)

| 속성 | 뜻 |
|---|---|
| `names` | 이 자리에 올 수 있는 이름의 종류. `kind`: `table` / `column` / `value` / `type` / `schema`, `qualifier`: 커서 앞의 `이름.` |
| `keywords` | 이 자리에 올 수 있는 키워드. 문법 순서를 따르되 다음 절(FROM, SET, VALUES, ON, WHERE …)이 먼저 |
| `tables` | 커서 자리에서 쓸 수 있는 테이블(안쪽 쿼리부터). `kind`: `table` / `cte` / `subquery`. CTE / 서브쿼리는 `columns` 를 가진다 |
| `ctes` | 커서 자리에서 쓸 수 있는 CTE 이름과 컬럼 |
| `prefix`, `replaceStart` | 쓰고 있는 낱말과 그 시작 위치 |
| `inLiteral` | 커서가 문자열 / 주석 안(후보 없음) |
| `recovered` | 커서 앞의 문법을 읽지 못해 토큰만 보고 어림한 결과 |

### 자리별 결과 예

| SQL (▮ = 커서) | names | keywords (앞쪽) |
|---|---|---|
| `▮` | | SELECT, INSERT INTO, UPDATE, DELETE FROM … |
| `select ▮ from T` | column | CASE, NULL … |
| `select a ▮` | | FROM … |
| `select * from ▮` | table | |
| `select * from T t ▮` | | WHERE, JOIN, LEFT JOIN …, GROUP BY, ORDER BY |
| `… join B b ▮` | | ON, USING |
| `… where ▮` | column | |
| `… where a ▮` | | IS NULL, IS NOT NULL, IN, LIKE, BETWEEN … |
| `… where a = 1 ▮` | | AND, OR, GROUP BY, ORDER BY … |
| `insert ▮` | | INTO |
| `insert into T (▮` | column | |
| `insert into T (a) ▮` | | VALUES, SELECT |
| `insert into T (a) values (▮` | value | |
| `update T ▮` | | SET |
| `update T set ▮` | column | |
| `update T set a = ▮` | value | |
| `delete ▮` | | FROM |
| `delete from T ▮` | | WHERE |
| `merge into T t using S s on (…) when matched then update set ▮` | column | |
| `with x as (select 1) select * from x where ▮` | column (tables: x 는 cte) | |

## 다른 기능

```ts
import { parse, splitStatements, tokenize, getDialect } from '@daracl/sql-parser';

parse('select * from A a join B b on a.id = b.id');
// [{ valid: true, tables: [{ name: 'A', alias: 'a', … }, { name: 'B', alias: 'b', … }] }]

parse('select * from A where and x = 1')[0].error;
// { message: 'syntax error, expect expression, actual and', offset: 22 }

parse('select 1 select 2').length;                    // 2 : ; 없이 이어 쓴 문도 나눈다
parse("select * from t where a = 'x")[0].error;       // { message: 'unterminated string', offset: 26 }

splitStatements('select 1; select 2', getDialect('h2'));   // [{ text: 'select 1', start: 0, end: 8 }, …]
tokenize('select `a` from t', getDialect('mysql'));          // 토큰 목록(주석 포함)
```

`parse` 의 문법 확인은 자동완성용 문법 범위 안에서만 정확하다. DDL 본문, 프로시저 블록처럼 건너뛰는 구간은 확인하지 않는다.

## 방언

| id | 다른 이름 | 물려받는 방언 |
|---|---|---|
| `standard` | sql, ansi, generic | |
| `h2` | | standard |
| `mysql` | | standard |
| `mariadb` | | mysql |
| `postgresql` | postgres, pg, pgsql | standard |
| `oracle` | | standard |
| `tibero` | | oracle |
| `sqlserver` | mssql, sybase, jtds | standard |
| `cubrid` | | standard |

`getDialect(name)` 는 대소문자 / 공백 / `-` `_` 를 무시하고 찾는다. 모르는 이름은 `standard` 다.

기본 방언은 방언 하나가 파일 하나다(`src/dialect/builtin/<id>.ts`). 기본 방언을 더할 때는 같은 모양의 파일을 만들고 `src/dialect/dialects.ts` 의 `builtinDialects` 목록에 넣는다.

### 새 DB 추가

**1) 기능 조합만 적는다(대부분 이것으로 끝난다)**

```ts
import { registerDialect } from '@daracl/sql-parser';

registerDialect({
  id: 'db2',
  name: 'DB2',
  extends: 'standard',                 // 물려받을 방언(생략하면 standard)
  aliases: ['DB2 UDB'],                // DB 종류 이름으로도 찾게 한다
  features: { limitOffset: false, fetchFirst: true },   // 켜거나 끌 문법 기능
  reserved: ['CURRENT'],               // 별칭으로 읽지 않을 낱말
  functions: ['VALUE', 'DAYS'],        // 함수 후보
  startKeywords: ['VALUES'],           // 문 시작 후보
});

complete('select * from A order by x ', 27, { dialect: 'db2' }).keywords;   // FETCH 가 있고 LIMIT 은 없다
```

**2) 다른 방언과 거의 같으면 물려받고 다른 부분만 적는다**

```ts
registerDialect({ id: 'altibase', extends: 'oracle', features: { limitOffset: true }, reserved: ['LIMIT'] });
```

**3) 그 DB 에만 있는 문은 `statements` 로 문법을 더한다**

```ts
registerDialect({
  id: 'mydb',
  startKeywords: ['ANALYZE TABLE'],
  statements: {
    // ANALYZE TABLE 테이블 [COMPUTE | ESTIMATE] STATISTICS
    ANALYZE: (p) => {
      p.need('TABLE');
      p.table();                       // 커서가 여기면 names 에 table 이 들어간다
      if (!p.kw('COMPUTE')) p.kw('ESTIMATE');
      p.need('STATISTICS');
    },
  },
});
```

`statements` 의 키는 문의 첫 낱말(대문자)이다. 함수가 받는 `p`(`GrammarApi`): `kw`, `need`, `sym`, `needSym`, `table`, `tableRefs`, `column`, `expression`, `expressionList`, `query`, `newName`, `skipRest`, `has`.
`kw` / `need` 로 읽는 키워드는 커서 자리에서 자동으로 후보가 된다.

### 문법 기능(`SqlFeature`)

| 구분 | 기능 |
|---|---|
| 어휘 | `backtickIdentifier`, `bracketIdentifier`, `doubleQuoteString`, `backslashEscape`, `hashComment`, `doubleSlashComment`, `nestedComment`, `dollarQuotedString`, `qQuoteString`, `atVariable`, `hashIdentifier`, `slashSeparator`, `goSeparator` |
| 조회 | `limitOffset`, `limitComma`, `top`, `fetchFirst`, `offsetRows`, `connectBy`, `minus`, `qualify`, `distinctOn`, `apply`, `straightJoin`, `lateral`, `tableHint`, `indexHint` |
| 변경 | `returning`, `outputClause`, `merge`, `mergeKey`, `onDuplicateKey`, `onConflict`, `replaceInto`, `insertSet`, `dmlLimit`, `dmlFrom`, `dmlJoin` |
| 식 | `doubleColonCast`, `ilike`, `regexpOperator`, `logicalSymbols`, `arraySyntax`, `questionOperator`, `collectionLiteral` |
| 문 | `useStatement`, `showStatement` |

## 지원 범위와 한계

- 읽는 문: SELECT(WITH, 재귀 CTE 의 SEARCH / CYCLE, 집합 연산, 서브쿼리, 조인, GROUPING SETS, WINDOW 절, 윈도 함수, CASE, 잠금 절), INSERT, UPDATE, DELETE(MySQL 다중 테이블 포함), MERGE, TRUNCATE, DROP / ALTER TABLE(앞부분), CREATE TABLE(컬럼 이름과 자료형) / VIEW / INDEX
- 그 밖의 문(프로시저 블록, GRANT, 방언 전용 명령)은 건너뛴다. 그 안의 커서는 토큰만 보고 어림한다(`recovered: true`). `parse` 는 건너뛴 문을 문법에 맞는 것으로 본다
- `;` 없이 이어 쓴 문(`select 1 select 2`)은 다음 문의 첫 낱말(SELECT, INSERT, UPDATE, DELETE, MERGE, WITH, CREATE, DROP, ALTER, TRUNCATE)에서 나눈다
- 닫히지 않은 문자열 / 주석 / 인용 이름은 `parse` 에서 오류다(`unterminated string` 등)
- `BEGIN … END` 블록 안의 `;` 는 문장 구분으로 본다
- PIVOT / UNPIVOT, MODEL, MATCH_RECOGNIZE, JSON_TABLE, 다중 테이블 INSERT(INSERT ALL)는 읽지 못한다. 윈도 프레임(ROWS BETWEEN …), 배열 첨자(`a[1:2]`), CREATE TABLE 의 컬럼 제약 / 기본값 안쪽은 자세히 읽지 않는다

### 검증한 SQL

Java 판 `daracl-sql-formatter` / `daracl-sql-parser` 의 테스트 SQL(입력 1,597개)로 확인했다. 그쪽에서 정상으로 보는 SQL 1,072개는 모두 `parse` 를 통과한다. 그쪽에서 틀렸다고 보는 SQL 65개 중 64개는 오류로 나온다. 남은 1개는 `;` 없이 이어 쓴 두 SELECT 이며, 이 라이브러리는 Java 판 `daracl-sql-parser` 처럼 두 문으로 나눈다.

## 개발

```bash
pnpm install
pnpm test          # jest
pnpm typecheck
pnpm lint
pnpm build         # dist: ES / CJS / UMD(min 포함) + d.ts
```

## License

MIT
