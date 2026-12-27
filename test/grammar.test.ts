import { getDialect, parse, splitStatements, tokenize } from '../src/index';
import { at, kinds, tableNames } from './helpers';

/** 문장마다 문법에 맞는지 */
const valid = (sql: string, dialect?: string) => parse(sql, { dialect }).map((item) => item.valid);
/** 첫 오류의 메시지 */
const errorOf = (sql: string, dialect?: string) => parse(sql, { dialect }).find((item) => !item.valid)?.error?.message;

describe('렉서', () => {
  test('위치 바인드, 문자 집합 문자열, nq 문자열, 숫자', () => {
    const oracle = getDialect('oracle');
    expect(tokenize('a = :1', oracle)[2]).toMatchObject({ type: 'param', text: ':1' });
    expect(tokenize('select nq\'<a\'b>\' from dual', oracle)[1]).toMatchObject({ type: 'string', text: 'nq\'<a\'b>\'' });
    expect(tokenize('select _utf8mb4\'x\'', getDialect('mysql'))[1]).toMatchObject({ type: 'string', text: '_utf8mb4\'x\'' });
    expect(tokenize('1. .5 0b101', oracle).map((token) => token.text)).toEqual(['1.', '.5', '0b101']);
  });

  test('방언마다 다른 주석과 이름', () => {
    expect(tokenize('a // b', getDialect('cubrid'))[1]!.type).toBe('comment');
    expect(tokenize('a // b', getDialect('oracle')).map((token) => token.type)).toEqual(['word', 'operator', 'operator', 'word']);
    // 블록 주석 안의 블록 주석
    expect(tokenize('/* a /* b */ c */ x', getDialect('postgresql')).map((token) => token.text)).toEqual(['/* a /* b */ c */', 'x']);
    expect(tokenize('/* a /* b */ c */ x', getDialect('oracle'))[0]!.text).toBe('/* a /* b */');
    expect(tokenize('select #tmp.id', getDialect('sqlserver'))[1]).toMatchObject({ type: 'word', text: '#tmp' });
    expect(tokenize('select $$a$$', getDialect('h2'))[1]!.type).toBe('string');
  });
});

describe('문장', () => {
  test('; 없이 이어 쓴 문을 나눈다', () => {
    expect(valid('select 1 select 2', 'oracle')).toEqual([true, true]);
    expect(parse('select * from A select * from B').map((item) => item.tables.map((table) => table.name))).toEqual([['A'], ['B']]);
    // 문의 첫 낱말이 아니면 오류
    expect(valid('select 1 from A B C')).toEqual([false]);
    // 커서는 마지막 문을 본다
    expect(kinds(at('select 1 from A select * from B where |'))).toEqual(['column']);
    expect(tableNames(at('select 1 from A select * from B where |'))).toEqual(['B']);
  });

  test('GO 뒤의 반복 횟수', () => {
    expect(splitStatements('select 1\nGO 3\nselect 2', getDialect('sqlserver')).map((item) => item.text)).toEqual(['select 1', 'select 2']);
  });

  test('닫히지 않은 문자열 / 주석 / 인용 이름은 오류', () => {
    expect(errorOf('select * from t where a = \'x', 'oracle')).toBe('unterminated string');
    expect(errorOf('select 1 /* x', 'mysql')).toBe('unterminated comment');
    expect(errorOf('select [a from t', 'sqlserver')).toBe('unterminated quoted identifier');
  });
});

describe('SELECT 문법', () => {
  test('GROUPING SETS, HAVING 이 먼저 오는 GROUP BY', () => {
    expect(valid('select a, b from t group by grouping sets ((a, b), (a), ())')).toEqual([true]);
    expect(valid('select a from t group by cube (a, b), rollup (a)')).toEqual([true]);
    expect(valid('select a from t having count(*) > 0 group by a', 'oracle')).toEqual([true]);
  });

  test('WINDOW 절과 창 이름', () => {
    expect(valid('select sum(x) over w, rank() over (w order by y) from t window w as (partition by a)')).toEqual([true]);
    // WINDOW 를 커서 후보로 내놓지는 않는다
    expect(at('select * from t where a = 1 |').keywords).not.toContain('WINDOW');
  });

  test('잠금 절', () => {
    expect(valid('select * from t for update of a wait 5', 'oracle')).toEqual([true]);
    expect(valid('select * from t for no key update skip locked', 'postgresql')).toEqual([true]);
    expect(valid('select * from t for share', 'postgresql')).toEqual([true]);
    expect(valid('select * from t lock in share mode', 'mysql')).toEqual([true]);
    expect(valid('select id from t for json path, root(\'x\')', 'sqlserver')).toEqual([true]);
    // 단일 SELECT 의 FOR UPDATE 뒤에는 ORDER BY 가 올 수 없다
    expect(valid('select * from t for update order by a', 'oracle')).toEqual([false]);
    expect(valid('(select a from t) union (select a from s) order by a')).toEqual([true]);
  });

  test('재귀 CTE 의 SEARCH / CYCLE, DML 본문', () => {
    expect(valid('with r (id) as (select 1 from dual union all select id + 1 from r) search depth first by id set ord cycle id set cyc to 1 default 0 select * from r', 'oracle')).toEqual([true]);
    expect(valid('with gone as (delete from t where a = 1 returning id) select * from gone', 'postgresql')).toEqual([true]);
  });

  test('FROM 의 여러 모양', () => {
    expect(valid('select * from (values (1, \'a\'), (2, \'b\')) as v (id, name)')).toEqual([true]);
    expect(at('select v.| from (values (1)) as v (id)').tables[0]).toMatchObject({ kind: 'subquery', alias: 'v', columns: ['id'] });
    expect(valid('select * from rows from (json_to_record(\'{}\') as (a integer, b text collate "C")) with ordinality as r', 'postgresql')).toEqual([true]);
    expect(valid('select * from rows from (json_to_record(\'{}\') as (a))', 'postgresql')).toEqual([false]);
    expect(valid('select * from generate_series(1, 3) with ordinality as g(n, ord)', 'postgresql')).toEqual([true]);
    expect(valid('select * from emp e, lateral (select 1 from dual) x', 'oracle')).toEqual([true]);
    expect(valid('select * from prices for system_time as of timestamp \'2026-01-01 00:00:00\' p', 'mariadb')).toEqual([true]);
  });

  test('조인: 안쪽 조인이 먼저 ON 을 가져간다, 바깥 조인은 ON 이 필요하다', () => {
    const result = parse('select * from a inner join b inner join c on c.id = b.id on a.id = b.id')[0]!;
    expect(result.valid).toBe(true);
    expect(result.tables.map((table) => table.name)).toEqual(['a', 'b', 'c']);
    expect(valid('select * from a left join b where a.x = 1', 'mysql')).toEqual([false]);
    expect(valid('select * from a natural left join b')).toEqual([true]);
    expect(at('select * from A a left join B b |').keywords).toEqual(['ON', 'USING']);
  });

  test('인덱스 힌트(MySQL / CUBRID)', () => {
    expect(valid('select * from t1 a force index (ix_a) join t2 b use index (ix_b) on a.id = b.id', 'mysql')).toEqual([true]);
    expect(at('select * from posts use index (ix) where |', 'mysql').tables[0]).toMatchObject({ name: 'posts' });
    expect(valid('select id from posts where score > 10 using index ix_score(+), pk_users', 'cubrid')).toEqual([true]);
    expect(valid('select * from t force index (ix)', 'oracle')).toEqual([false]);
  });

  test('페이지 나누기', () => {
    expect(valid('select id from posts order by id limit 5, 10', 'tibero')).toEqual([true]);
    expect(valid('select id from posts limit all', 'postgresql')).toEqual([true]);
    expect(valid('select id from posts order by id for orderby_num() between 1 and 10', 'cubrid')).toEqual([true]);
    expect(valid('select a from t1 difference select a from t2 intersection select a from t3', 'cubrid')).toEqual([true]);
    expect(valid('select * from tree option (maxrecursion 100)', 'sqlserver')).toEqual([true]);
  });
});

describe('식', () => {
  test('Oracle', () => {
    expect(valid('select max(sal) keep (dense_rank first order by hiredate), collect(unique job) from emp', 'oracle')).toEqual([true]);
    expect(valid('select connect_by_root name root_name from emp connect by prior id = mgr', 'oracle')).toEqual([true]);
    expect(valid('select (a - b) day(9) to second, interval \'4 5:12\' day to minute from t', 'oracle')).toEqual([true]);
    expect(valid('select ts at time zone \'UTC\' from t', 'oracle')).toEqual([true]);
    expect(valid('select a from t where a ^= 1 and b ~= 2', 'oracle')).toEqual([true]);
    expect(valid('select dbms_random.value(low => 1, high => 10) from dual', 'oracle')).toEqual([true]);
    // ((서브쿼리) > 0 or …) 는 식으로 다시 읽는다
    expect(valid('select * from t where ((select count(*) from s) > 0 or (select count(*) from u) > 0)', 'oracle')).toEqual([true]);
  });

  test('PostgreSQL 배열과 연산자', () => {
    expect(valid('select array[1, 2], ids[1], ids[2:3], doc -> \'a\' ->> \'b\', doc #>> \'{a}\', doc ? \'k\' from t where tags && array[\'x\'] and code ~* \'^a\' and descr similar to \'%a%\'', 'postgresql')).toEqual([true]);
    expect(valid('select array(select id from t), id from t where a = any(array[1, 2])', 'postgresql')).toEqual([true]);
    expect(valid('select cast(x as integer[]), y::text[] from t', 'postgresql')).toEqual([true]);
    expect(valid('select ids[1] from t', 'mysql')).toEqual([false]);
  });

  test('MySQL 의 && / || / !, :=, COLLATE', () => {
    expect(valid('select * from t where (a = 1 || a = 2) && !(b = 3)', 'mysql')).toEqual([true]);
    expect(valid('select @row := @row + 1, _utf8mb4\'x\' collate utf8mb4_unicode_ci from t', 'mysql')).toEqual([true]);
    // 다른 방언의 || 는 문자열 잇기다
    expect(valid('select a || b from t where (a = 1 || b = 2)', 'oracle')).toEqual([false]);
  });

  test('시퀀스, 컬렉션, T-SQL 비교 연산자', () => {
    expect(valid('select next value for s1, previous value for s1', 'mariadb')).toEqual([true]);
    expect(valid('select next value for dbo.seq id', 'sqlserver')).toEqual([true]);
    expect(valid('select {1, 2}, set {\'a\'}, list {} from t where tags = {\'x\'}', 'cubrid')).toEqual([true]);
    expect(valid('select * from t where a !< 100 and b !> 1', 'sqlserver')).toEqual([true]);
  });
});

describe('DML / DDL 문법', () => {
  test('MySQL 다중 테이블 DELETE, 행 별칭', () => {
    expect(valid('delete l, d from logs l join details d on d.log_id = l.id where l.x = 1', 'mysql')).toEqual([true]);
    expect(parse('delete t1 from t1 join t2 on t1.id = t2.id', { dialect: 'mysql' })[0]!.tables.map((table) => table.name)).toEqual(['t1', 't2']);
    expect(valid('delete t where a = 1', 'oracle')).toEqual([true]);
    expect(valid('insert into t (a, b) values (1, 2) as new on duplicate key update b = new.b', 'mysql')).toEqual([true]);
    expect(valid('insert into members set id = 3, name = \'park\'', 'cubrid')).toEqual([true]);
  });

  test('T-SQL DML', () => {
    expect(valid('insert into m (id) output inserted.id into @log (id) values (1)', 'sqlserver')).toEqual([true]);
    expect(valid('update top (10) m set m.point += 1, @cnt = @cnt + 1 from members m', 'sqlserver')).toEqual([true]);
    expect(valid('delete top (100) from logs output deleted.* where a = 1', 'sqlserver')).toEqual([true]);
    expect(valid('merge target with (holdlock) as t using (values (1)) as s (id) on t.id = s.id when not matched by source then delete output $action, inserted.id', 'sqlserver')).toEqual([true]);
    // MERGE 의 INTO 를 생략하는 것은 T-SQL 뿐이다
    expect(valid('merge t using s on t.id = s.id when matched then delete', 'oracle')).toEqual([false]);
  });

  test('RETURN … INTO, MERGE … DO NOTHING', () => {
    expect(valid('delete from logs l where l.a < 1 return l.id into :ids', 'oracle')).toEqual([true]);
    expect(valid('merge into t using s on t.id = s.id when matched and s.deleted then do nothing', 'postgresql')).toEqual([true]);
  });

  test('CREATE TABLE / INDEX / VIEW', () => {
    expect(valid('create table t (id int primary key, name varchar(10) not null, constraint pk primary key (id))')).toEqual([true]);
    expect(valid('create table t (a, b) as select 1, 2 from dual', 'oracle')).toEqual([true]);
    expect(valid('create table t like s', 'mysql')).toEqual([true]);
    expect(valid('create table t', 'postgresql')).toEqual([false]);
    expect(valid('create table t (id int4, name)', 'postgresql')).toEqual([false]);
    // 컬럼 이름 뒤의 커서: 자료형 후보
    expect(kinds(at('create table t (id |'))).toEqual(['type']);
    expect(valid('create index concurrently if not exists ix on t using btree (lower(email)) where email is not null', 'postgresql')).toEqual([true]);
    expect(valid('create view v as select id from t with read only', 'oracle')).toEqual([true]);
  });
});

describe('DB 고유 리터럴', () => {
  const each = (dialect: string, literals: string[]) => {
    literals.forEach((literal) => {
      expect([literal, valid(`insert into t (a) values (${literal})`, dialect)]).toEqual([literal, [true]]);
      expect([literal, valid(`update t set a = ${literal} where id = 1`, dialect)]).toEqual([literal, [true]]);
      expect([literal, valid(`select ${literal}`, dialect)]).toEqual([literal, [true]]);
    });
  };

  test('시간 타입 리터럴의 수식어', () => {
    each('h2', ['TIME WITH TIME ZONE \'10:20:30+09:00\'', 'TIMESTAMP WITH TIME ZONE \'2026-01-02 10:20:30+09:00\'', 'TIMESTAMP WITHOUT TIME ZONE \'2026-01-02 10:20:30\'']);
    each('standard', ['TIME WITH TIME ZONE \'10:20:30+09:00\'', 'TIMESTAMP WITH TIME ZONE \'2026-01-02 10:20:30+09:00\'']);
    each('postgresql', ['TIME WITH TIME ZONE \'10:20:30+09\'', 'TIMESTAMP(3) \'2026-01-02 10:20:30.123\'', 'TIMESTAMP(3) WITH TIME ZONE \'2026-01-02 10:20:30.123+09\'']);
    each('oracle', ['TIMESTAMP WITH LOCAL TIME ZONE \'2026-01-02 10:20:30\'', 'TIMESTAMP \'2026-01-02 10:20:30.123 +09:00\'']);
  });

  test('타입 이름 문자열 리터럴', () => {
    each('postgresql', ['TIMETZ \'10:20:30+09\'', 'TIMESTAMPTZ \'2026-01-02 10:20:30+09\'', 'point \'(1,2)\'', 'inet \'192.168.0.1\'', 'json \'{"a":1}\'', 'pg_catalog.int4 \'1\'']);
    each('cubrid', ['DATETIME \'2026-01-02 10:20:30.123\'', 'TIMESTAMPTZ \'2026-01-02 10:20:30 +09:00\'', 'TIMESTAMPLTZ \'2026-01-02 10:20:30 +09:00\'', 'DATETIMETZ \'2026-01-02 10:20:30.123 +09:00\'', 'DATETIMELTZ \'2026-01-02 10:20:30.123 +09:00\'']);
    each('h2', ['JSON \'{"a":1}\'', 'UUID \'123e4567-e89b-12d3-a456-426614174000\'', 'GEOMETRY \'POINT (1 2)\'']);
    each('standard', ['UUID \'123e4567-e89b-12d3-a456-426614174000\'', 'BX\'CAFE\'']);
  });

  test('배열 / 집합 / 맵 리터럴과 첨자', () => {
    each('standard', ['[1, 2, 3]', '[]', '[[1, 2], [3]]', '{\'a\': 1}', '{\'a\':1, \'b\':2}', '{1, 2, 3}', '{}']);
    each('h2', ['ARRAY[1, 2, 3]']);
    each('cubrid', ['{1, 2, 3}', '{\'a\', \'b\'}']);
    expect(valid('select a[1], b[1][2], c[1:2] from t', 'standard')).toEqual([true]);
    expect(valid('select [1, 2, 3] as a, [\'a\', \'b\'] as b', 'standard')).toEqual([true]);
    // 이 문법이 없는 DB 는 그대로 오류다
    expect(valid('select [1, 2] from t', 'mysql')).toEqual([false]);
    expect(valid('select [1, 2] from dual', 'oracle')).toEqual([false]);
    expect(valid('select {1, 2} from t', 'postgresql')).toEqual([false]);
    // SQL Server 의 [이름] 은 인용 식별자다
    expect(tableNames(at('select [a] from [dbo].[t] where |', 'sqlserver'))).toEqual(['t']);
  });

  test('타입 이름을 컬럼 이름으로 써도 된다', () => {
    expect(valid('select time, date, timestamp, point, datetime, bit, box, path, line, money from t')).toEqual([true]);
    expect(valid('select t.point from t where time = \'10:20:30\'', 'postgresql')).toEqual([true]);
    expect(valid('select timestamp from t where timestamp > 1', 'h2')).toEqual([true]);
    // 예약어 뒤의 문자열은 타입 리터럴이 아니다
    expect(valid('select case when a = 1 then \'x\' else \'y\' end from t', 'postgresql')).toEqual([true]);
    expect(valid('select a from t where b like \'x%\' and c in (\'a\', \'b\')', 'postgresql')).toEqual([true]);
  });

  test('리터럴 뒤에서도 자동완성 문맥을 안다', () => {
    const result = at('select * from emp e where e.hired > TIMESTAMP WITH TIME ZONE \'2026-01-02 10:20:30+09:00\' and e.|', 'h2');
    expect(result.recovered).toBe(false);
    expect(tableNames(result)).toEqual(['emp e']);
    expect(at('select * from t where a = [1, 2] and |', 'standard').recovered).toBe(false);
    expect(at('update t set a = TIMETZ \'10:20:30+09\' where |', 'postgresql').recovered).toBe(false);
  });

  test('xmlparse(document …)', () => {
    expect(valid('insert into t (a) values (XMLPARSE(DOCUMENT \'<a>1</a>\'))', 'standard')).toEqual([true]);
    expect(valid('select xmlparse(content \'<a/>\'), document from t', 'postgresql')).toEqual([true]);
  });
});
