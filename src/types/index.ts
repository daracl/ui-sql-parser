/** 토큰 종류 */
export type TokenType = 'word' | 'quoted' | 'string' | 'number' | 'param' | 'operator' | 'punct' | 'comment';

export interface Token {
  type: TokenType;
  /** 원문 */
  text: string;
  /** 대문자(낱말 비교용). 인용 식별자 / 문자열은 원문 그대로 */
  upper: string;
  /** 원문에서의 시작 위치(포함) */
  start: number;
  /** 원문에서의 끝 위치(제외) */
  end: number;
  /** 닫히지 않은 문자열 / 주석 / 인용 식별자 */
  unterminated?: boolean;
}

/**
 * 방언이 켜고 끄는 문법 기능. 새 DB 는 이 값의 조합만으로 대부분 표현한다.
 * (daracl-sql-parser 의 SqlFeature 를 자동완성에 필요한 만큼 옮긴 것)
 */
export type SqlFeature =
  // ---- lexer
  /** `name` 식별자 */
  | 'backtickIdentifier'
  /** [name] 식별자 */
  | 'bracketIdentifier'
  /** "text" 를 문자열로 본다(MySQL). 끄면 인용 식별자 */
  | 'doubleQuoteString'
  /** 문자열 안의 \ 이스케이프 */
  | 'backslashEscape'
  /** # 한 줄 주석 */
  | 'hashComment'
  /** $$text$$ / $tag$text$tag$ 문자열 */
  | 'dollarQuotedString'
  /** q'[text]' 문자열 */
  | 'qQuoteString'
  /** @name 변수 */
  | 'atVariable'
  /** 줄에 혼자 있는 / 로 문장을 나눈다 */
  | 'slashSeparator'
  /** 줄에 혼자 있는 GO 로 문장을 나눈다 */
  | 'goSeparator'
  /** // 한 줄 주석 */
  | 'doubleSlashComment'
  /** 블록 주석 안의 블록 주석 */
  | 'nestedComment'
  /** #name / ##name 임시 테이블 이름 */
  | 'hashIdentifier'
  // ---- parser
  /** LIMIT n [OFFSET m] */
  | 'limitOffset'
  /** LIMIT m, n */
  | 'limitComma'
  /** SELECT TOP n */
  | 'top'
  /** FETCH FIRST n ROWS ONLY */
  | 'fetchFirst'
  /** OFFSET n ROWS */
  | 'offsetRows'
  /** DML 의 RETURNING */
  | 'returning'
  /** DML 의 OUTPUT */
  | 'outputClause'
  /** MERGE INTO … USING … ON … WHEN */
  | 'merge'
  /** MERGE INTO t (cols) KEY (cols) VALUES (H2) */
  | 'mergeKey'
  /** INSERT … ON DUPLICATE KEY UPDATE */
  | 'onDuplicateKey'
  /** INSERT … ON CONFLICT */
  | 'onConflict'
  /** REPLACE INTO */
  | 'replaceInto'
  /** INSERT … SET col = value */
  | 'insertSet'
  /** START WITH / CONNECT BY */
  | 'connectBy'
  /** MINUS 집합 연산 */
  | 'minus'
  /** expr::type */
  | 'doubleColonCast'
  /** ILIKE */
  | 'ilike'
  /** REGEXP / RLIKE */
  | 'regexpOperator'
  /** && / || / ! 를 AND / OR / NOT 으로 본다 */
  | 'logicalSymbols'
  /** ARRAY[…], array(서브쿼리), 이름[n], 이름[a:b] */
  | 'arraySyntax'
  /** ? / ?| / ?& 를 연산자로 본다(JSON). 파라미터 ? 와 겹친다 */
  | 'questionOperator'
  /** {…}, SET {…}, LIST {…} 컬렉션 값 */
  | 'collectionLiteral'
  /** FROM t USE / FORCE / IGNORE INDEX (…) */
  | 'indexHint'
  /** CROSS APPLY / OUTER APPLY */
  | 'apply'
  /** UPDATE / DELETE 의 ORDER BY / LIMIT */
  | 'dmlLimit'
  /** UPDATE … FROM, DELETE … USING / FROM */
  | 'dmlFrom'
  /** UPDATE t1 JOIN t2 … SET */
  | 'dmlJoin'
  /** FROM t WITH (NOLOCK) */
  | 'tableHint'
  /** QUALIFY */
  | 'qualify'
  /** SELECT DISTINCT ON (…) */
  | 'distinctOn'
  /** STRAIGHT_JOIN */
  | 'straightJoin'
  /** LATERAL */
  | 'lateral'
  /** USE name */
  | 'useStatement'
  /** SHOW … */
  | 'showStatement';

/** 이름이 올 자리의 종류 */
export type NameKind =
  /** 테이블 / 뷰 */
  | 'table'
  /** 컬럼이나 식 */
  | 'column'
  /** 값(values ( 안, set 컬럼 = 뒤). 컬럼도 올 수 있지만 값이 먼저다 */
  | 'value'
  /** 자료형(cast as 뒤) */
  | 'type'
  /** 스키마 / DB(use 뒤) */
  | 'schema';

export interface NameExpectation {
  kind: NameKind;
  /** 커서 앞의 `이름.` 한정자(예: `a.|` → ['a'], `s.t.|` → ['s', 't']) */
  qualifier: string[];
}

/** 커서 자리에서 보이는 테이블 */
export interface TableRef {
  /** table: 실제 테이블, cte: WITH 로 만든 이름, subquery: FROM 의 서브쿼리 */
  kind: 'table' | 'cte' | 'subquery';
  schema?: string;
  /** 서브쿼리는 빈 문자열 */
  name: string;
  alias?: string;
  /** 서브쿼리 / CTE 가 내보내는 컬럼 이름(알 수 있을 때) */
  columns?: string[];
}

export interface CteRef {
  name: string;
  columns: string[];
}

/** 자동완성에 필요한 커서 자리 정보 */
export interface CompletionResult {
  /** 쓴 방언의 id */
  dialect: string;
  /** 이 자리에 올 수 있는 이름의 종류(문법 순서) */
  names: NameExpectation[];
  /** 이 자리에 올 수 있는 키워드(먼저 보여 줄 순서) */
  keywords: string[];
  /** 커서 자리에서 쓸 수 있는 테이블(안쪽 쿼리부터) */
  tables: TableRef[];
  /** 커서 자리에서 쓸 수 있는 CTE */
  ctes: CteRef[];
  /** 쓰고 있는 낱말(커서 앞 부분) */
  prefix: string;
  /** 쓰고 있는 낱말의 시작 위치(바꿔 넣을 범위의 시작) */
  replaceStart: number;
  /** 커서가 문자열 / 주석 안 */
  inLiteral: boolean;
  /** 문법 분석이 안 되어 토큰만 보고 어림한 결과 */
  recovered: boolean;
}

export interface StatementRange {
  /** 구분자를 뺀 문장 */
  text: string;
  start: number;
  end: number;
}

export interface CompleteOptions {
  /** 방언 id 나 DB 종류 이름(대소문자 무시). 모르면 standard */
  dialect?: string;
}

/** 문법 확장이 쓰는 파서 기능(방언 정의의 statements 에서 받는다) */
export interface GrammarApi {
  /** 키워드(여러 낱말이면 이어진 구)를 읽는다. 없으면 false. 커서 자리면 후보로 남긴다 */
  kw: (...words: string[]) => boolean;
  /** 키워드가 꼭 와야 한다 */
  need: (...words: string[]) => void;
  /** 기호를 읽는다 */
  sym: (text: string) => boolean;
  needSym: (text: string) => void;
  /** 테이블 이름 [별칭]. 범위에 넣는다 */
  table: () => void;
  /** 테이블 목록(조인 포함) */
  tableRefs: () => void;
  /** 컬럼 이름 하나 */
  column: () => void;
  /** 식 */
  expression: () => void;
  /** 식 목록 */
  expressionList: () => void;
  /** SELECT 문(집합 연산 포함) */
  query: () => void;
  /** 새 이름(자동완성하지 않는다) */
  newName: () => void;
  /** 문장 끝까지 건너뛴다 */
  skipRest: () => void;
  /** 이 방언에 기능이 있는지 */
  has: (feature: SqlFeature) => boolean;
}

export type StatementParser = (api: GrammarApi) => void;

/**
 * 방언 정의. 새 DB 는 이것만 등록하면 된다.
 * extends 로 다른 방언을 물려받고 다른 부분만 적는다.
 */
export interface SqlDialectDefinition {
  /** 소문자 id */
  id: string;
  /** 화면에 보일 이름 */
  name?: string;
  /** 물려받을 방언 id(기본 standard) */
  extends?: string;
  /** 같은 방언으로 볼 다른 이름(DB 종류 문자열 등) */
  aliases?: string[];
  /** 켜거나(true) 끌(false) 기능 */
  features?: Partial<Record<SqlFeature, boolean>>;
  /** 더할 예약어(별칭으로 읽지 않을 낱말) */
  reserved?: string[];
  /** 예약어에서 뺄 낱말 */
  nonReserved?: string[];
  /** 더할 함수 이름 */
  functions?: string[];
  /** 더할 자료형 이름 */
  dataTypes?: string[];
  /** 문 시작에 올 수 있는 키워드(후보에 더한다) */
  startKeywords?: string[];
  /** 문법 확장: 문의 첫 낱말(대문자) → 그 문을 읽는 함수 */
  statements?: Record<string, StatementParser>;
}

/** 물려받기를 끝낸 방언 */
export interface SqlDialect {
  id: string;
  name: string;
  features: ReadonlySet<SqlFeature>;
  reserved: ReadonlySet<string>;
  functions: readonly string[];
  dataTypes: readonly string[];
  startKeywords: readonly string[];
  statements: Readonly<Record<string, StatementParser>>;
  has: (feature: SqlFeature) => boolean;
}
