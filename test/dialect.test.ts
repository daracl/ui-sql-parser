import { dialectIds, getDialect, hasDialect, parse, registerDialect, splitStatements, tokenize } from '../src/index';
import { at, kinds } from './helpers';

describe('방언', () => {
  test('기본 방언 8개 + standard, DB 종류 이름으로 찾는다', () => {
    expect(dialectIds()).toEqual(expect.arrayContaining(['standard', 'h2', 'mysql', 'mariadb', 'oracle', 'sqlserver', 'postgresql', 'cubrid', 'tibero']));
    expect(getDialect('SQL Server').id).toBe('sqlserver');
    expect(getDialect('MSSQL').id).toBe('sqlserver');
    expect(getDialect('PostgreSQL').id).toBe('postgresql');
    expect(getDialect('MariaDB').id).toBe('mariadb');
    expect(getDialect('TIBERO').id).toBe('tibero');
    expect(getDialect('CUBRID').id).toBe('cubrid');
    // 모르는 DB 는 standard
    expect(getDialect('nothing').id).toBe('standard');
    expect(getDialect(undefined).id).toBe('standard');
    expect(hasDialect('nothing')).toBe(false);
  });

  test('방언마다 다른 문법', () => {
    // LIMIT
    expect(at('select * from A order by x |', 'mysql').keywords).toContain('LIMIT');
    expect(at('select * from A order by x |', 'oracle').keywords).not.toContain('LIMIT');
    expect(at('select * from A order by x |', 'oracle').keywords).toContain('FETCH');
    expect(at('select * from A order by x |', 'sqlserver').keywords).toContain('OFFSET');
    // TOP
    expect(at('select |', 'sqlserver').keywords).toContain('TOP');
    expect(at('select |', 'mysql').keywords).not.toContain('TOP');
    // CONNECT BY (Oracle, Tibero, CUBRID)
    expect(at('select * from A where x = 1 |', 'oracle').keywords).toEqual(expect.arrayContaining(['START WITH', 'CONNECT BY']));
    expect(at('select * from A where x = 1 |', 'tibero').keywords).toContain('CONNECT BY');
    expect(at('select * from A where x = 1 |', 'cubrid').keywords).toContain('CONNECT BY');
    expect(at('select * from A where x = 1 |', 'mysql').keywords).not.toContain('CONNECT BY');
    expect(kinds(at('select * from A start with id = 1 connect by prior id = |', 'oracle'))).toEqual(['column']);
    // MINUS
    expect(at('select a from A |', 'oracle').keywords).toContain('MINUS');
    expect(at('select a from A |', 'postgresql').keywords).not.toContain('MINUS');
    // RETURNING / ON CONFLICT / ON DUPLICATE KEY
    expect(at('insert into T (a) values (1) |', 'postgresql').keywords).toEqual(expect.arrayContaining(['ON CONFLICT', 'RETURNING']));
    expect(at('insert into T (a) values (1) |', 'mysql').keywords).toEqual(['ON DUPLICATE KEY UPDATE']);
    expect(kinds(at('insert into T (a) values (1) on duplicate key update |', 'mysql'))).toEqual(['column']);
    expect(at('insert into T |', 'mysql').keywords).toContain('SET');
    expect(at('insert into T |', 'oracle').keywords).not.toContain('SET');
    // UPDATE … FROM
    expect(at('update T set a = 1 |', 'postgresql').keywords).toContain('FROM');
    expect(at('update T set a = 1 |', 'oracle').keywords).not.toContain('FROM');
    // APPLY
    expect(at('select * from A a |', 'sqlserver').keywords).toEqual(expect.arrayContaining(['CROSS APPLY', 'OUTER APPLY']));
    // ILIKE
    expect(at('select * from A where x |', 'postgresql').keywords).toContain('ILIKE');
  });

  test('방언마다 다른 식별자 / 문자열', () => {
    expect(at('select * from `my table` t where |', 'mysql').tables[0]).toMatchObject({ name: 'my table', alias: 't' });
    expect(at('select * from [my table] t where |', 'sqlserver').tables[0]).toMatchObject({ name: 'my table', alias: 't' });
    expect(at('select * from "My Table" t where |', 'oracle').tables[0]).toMatchObject({ name: 'My Table', alias: 't' });
    // MySQL 의 "…" 는 문자열이다
    expect(tokenize('select "a"', getDialect('mysql'))[1]!.type).toBe('string');
    expect(tokenize('select "a"', getDialect('oracle'))[1]!.type).toBe('quoted');
    expect(tokenize('select q\'[it\'s]\' from dual', getDialect('oracle'))[1]).toMatchObject({ type: 'string', text: 'q\'[it\'s]\'' });
    expect(tokenize('select $$a;b$$', getDialect('postgresql'))[1]!.type).toBe('string');
    expect(tokenize('select 1 # note', getDialect('mysql'))[2]!.type).toBe('comment');
    expect(at('select a::|', 'postgresql').names).toEqual([{ kind: 'type', qualifier: [] }]);
  });

  test('문장 나누기', () => {
    const standard = getDialect('standard');
    expect(splitStatements('select 1; select \'a;b\'; -- x;\nselect 3', standard).map((item) => item.text)).toEqual(['select 1', 'select \'a;b\'', '-- x;\nselect 3']);
    expect(splitStatements('select 1\nGO\nselect 2', getDialect('sqlserver')).map((item) => item.text)).toEqual(['select 1', 'select 2']);
    expect(splitStatements('select 1\n/\nselect 2 / 1', getDialect('oracle')).map((item) => item.text)).toEqual(['select 1', 'select 2 / 1']);
    expect(splitStatements('  select 1 ;', standard)[0]).toEqual({ text: 'select 1', start: 2, end: 10 });
  });

  test('문법 확인과 테이블 찾기', () => {
    const [ok] = parse('select a.x, b.y from A a join S.B b on a.id = b.id where a.x in (select x from C)');
    expect(ok!.valid).toBe(true);
    expect(ok!.tables.map((item) => item.name)).toEqual(['A', 'B', 'C']);
    const [bad] = parse('select * from A where and x = 1');
    expect(bad!.valid).toBe(false);
    expect(bad!.error!.offset).toBe(22);
    expect(parse('update T set a = 1 where b = 2; delete from T').map((item) => item.valid)).toEqual([true, true]);
  });
});

describe('새 방언 추가', () => {
  test('기능 조합만으로 등록한다', () => {
    registerDialect({ id: 'informix', name: 'Informix', extends: 'standard', aliases: ['Informix IDS'], features: { limitOffset: false, fetchFirst: true }, functions: ['VALUE'], startKeywords: ['VALUES'] });
    expect(getDialect('informix ids').id).toBe('informix');
    expect(getDialect('informix').functions).toContain('VALUE');
    expect(at('|', 'informix').keywords).toContain('VALUES');
    expect(at('select * from A order by x |', 'informix').keywords).toContain('FETCH');
    expect(at('select * from A order by x |', 'informix').keywords).not.toContain('LIMIT');
    expect(kinds(at('select * from A a where |', 'informix'))).toEqual(['column']);
  });

  test('다른 방언을 물려받고 일부만 바꾼다', () => {
    registerDialect({ id: 'goldilocks', extends: 'oracle', features: { limitOffset: true }, reserved: ['LIMIT'] });
    expect(at('select * from A order by x |', 'goldilocks').keywords).toEqual(expect.arrayContaining(['LIMIT', 'FETCH']));
    expect(at('select * from A where x = 1 |', 'goldilocks').keywords).toContain('CONNECT BY');
    expect(getDialect('goldilocks').functions).toContain('NVL');
  });

  test('새 문은 statements 로 문법을 더한다', () => {
    registerDialect({
      id: 'mydb',
      extends: 'standard',
      startKeywords: ['ANALYZE TABLE'],
      statements: {
        // ANALYZE TABLE 테이블 [COMPUTE | ESTIMATE] STATISTICS
        ANALYZE: (p) => {
          p.need('TABLE');
          p.table();
          if (!p.kw('COMPUTE')) p.kw('ESTIMATE');
          p.need('STATISTICS');
        },
      },
    });
    expect(at('|', 'mydb').keywords).toContain('ANALYZE TABLE');
    expect(at('analyze |', 'mydb').keywords).toEqual(['TABLE']);
    expect(kinds(at('analyze table |', 'mydb'))).toEqual(['table']);
    expect(at('analyze table T |', 'mydb').keywords).toEqual(expect.arrayContaining(['COMPUTE', 'ESTIMATE', 'STATISTICS']));
    expect(parse('analyze table T compute statistics', { dialect: 'mydb' })[0]!.valid).toBe(true);
    // 다른 방언에는 영향이 없다
    expect(at('analyze |', 'standard').recovered).toBe(true);
  });
});

describe('추가 방언(DB2, Derby, HSQLDB, SQLite, Firebird, ClickHouse, Altibase)', () => {
  const valid = (sql: string, dialect: string) => parse(sql, { dialect }).map((item) => item.valid);

  test('DB 종류 이름으로 찾는다', () => {
    expect(dialectIds()).toEqual(expect.arrayContaining(['db2', 'derby', 'hsqldb', 'sqlite', 'firebird', 'clickhouse', 'altibase']));
    ['db2', 'derby', 'hsqldb', 'sqlite', 'firebird', 'clickhouse', 'altibase'].forEach((id) => expect(getDialect(id.toUpperCase()).id).toBe(id));
    expect(getDialect('sqlite3').id).toBe('sqlite');
    expect(getDialect('Apache Derby').id).toBe('derby');
  });

  test('공통 문장은 모든 방언에서 읽는다', () => {
    ['db2', 'derby', 'hsqldb', 'sqlite', 'firebird', 'clickhouse', 'altibase'].forEach((dialect) => {
      expect([dialect, valid('select a.id, count(*) from emp a join dept d on a.dept_id = d.id where a.name like \'x%\' group by a.id having count(*) > 1 order by 1', dialect)]).toEqual([dialect, [true]]);
      expect([dialect, valid('insert into t (a, b) values (1, \'x\'); update t set a = 2 where b = \'x\'; delete from t where a = 2', dialect)]).toEqual([dialect, [true, true, true]]);
    });
  });

  test('행 수 제한', () => {
    // LIMIT 가 있는 DB
    ['hsqldb', 'sqlite', 'clickhouse', 'altibase', 'db2'].forEach((dialect) => expect([dialect, at('select * from A order by x |', dialect).keywords]).toEqual([dialect, expect.arrayContaining(['LIMIT'])]));
    // LIMIT 가 없는 DB 는 OFFSET / FETCH 만
    ['derby', 'firebird'].forEach((dialect) => {
      expect([dialect, at('select * from A order by x |', dialect).keywords]).toEqual([dialect, expect.not.arrayContaining(['LIMIT'])]);
      expect(at('select * from A order by x |', dialect).keywords).toContain('FETCH');
      expect(valid('select * from t order by a offset 5 rows fetch first 10 rows only', dialect)).toEqual([true]);
    });
    expect(at('select * from A order by x |', 'sqlite').keywords).not.toContain('FETCH');
    expect(valid('select * from t limit 5, 10', 'sqlite')).toEqual([true]);
    expect(valid('select * from t limit 5, 10', 'clickhouse')).toEqual([true]);
    expect(valid('select * from t limit 5, 10', 'altibase')).toEqual([true]);
    expect(at('select |', 'hsqldb').keywords).toContain('TOP');
    expect(at('select |', 'db2').keywords).not.toContain('TOP');
  });

  test('방언마다 다른 문법', () => {
    // SQLite : [이름] / `이름`, ON CONFLICT, RETURNING, REPLACE INTO
    expect(valid('select [a], `b` from [t] where c = @p', 'sqlite')).toEqual([true]);
    expect(at('insert into T (a) values (1) |', 'sqlite').keywords).toEqual(expect.arrayContaining(['ON CONFLICT', 'RETURNING']));
    expect(valid('replace into t (a) values (1)', 'sqlite')).toEqual([true]);
    expect(valid('insert into t (a) values (1) on conflict (a) do update set a = 2 returning a', 'sqlite')).toEqual([true]);
    // Firebird : RETURNING
    expect(valid('insert into t (a) values (1) returning a', 'firebird')).toEqual([true]);
    // ClickHouse : 배열 / 맵 값, ::, ILIKE, 역슬래시 이스케이프
    expect(valid('select [1, 2] as a, {\'k\': 1} as m, x::String, arr[1] from `t` where name ilike \'a%\' and s = \'it\\\'s\'', 'clickhouse')).toEqual([true]);
    expect(at('select a from A where b |', 'clickhouse').keywords).toContain('ILIKE');
    // Altibase : Oracle 호환(CONNECT BY, MINUS)
    expect(at('select * from A where x = 1 |', 'altibase').keywords).toContain('CONNECT BY');
    expect(at('select a from A |', 'altibase').keywords).toContain('MINUS');
    expect(valid('select nvl(a, 0) from t minus select b from u', 'altibase')).toEqual([true]);
    expect(valid('insert into t (a, b, c, d, e) values (BYTE\'0102\', VARBYTE\'CAFE\', NIBBLE\'AB\', BIT\'10\', VARBIT\'1010\')', 'altibase')).toEqual([true]);
    // SQL Server : 타입의 정적 메서드
    expect(valid('insert into t (a, b) values (geometry::STGeomFromText(\'POINT(1 2)\', 0), geography::Point(37, 127, 4326))', 'sqlserver')).toEqual([true]);
    expect(valid('update t set h = hierarchyid::GetRoot() where id = 1', 'sqlserver')).toEqual([true]);
    expect(valid('select geometry::Parse(\'x\') from dual', 'oracle')).toEqual([false]);
    // 값 문법이 없는 DB 는 오류 그대로
    ['derby', 'firebird', 'altibase'].forEach((dialect) => expect([dialect, valid('select [1, 2] from t', dialect)]).not.toEqual([dialect, [true]]));
    ['db2', 'derby', 'hsqldb', 'sqlite', 'firebird'].forEach((dialect) => expect([dialect, valid('select {1, 2} from t', dialect)]).toEqual([dialect, [false]]));
    expect(valid('insert into t (a) values (ARRAY[1, 2, 3])', 'hsqldb')).toEqual([true]);
  });

  test('함수 / 자료형 후보', () => {
    expect(getDialect('sqlite').functions).toEqual(expect.arrayContaining(['STRFTIME', 'IFNULL', 'COUNT']));
    expect(getDialect('db2').functions).toEqual(expect.arrayContaining(['VARCHAR_FORMAT', 'LISTAGG']));
    expect(getDialect('firebird').dataTypes).toEqual(expect.arrayContaining(['INT128', 'DECFLOAT']));
    expect(getDialect('altibase').functions).toEqual(expect.arrayContaining(['NVL', 'DECODE']));
    expect(at('|', 'sqlite').keywords).toEqual(expect.arrayContaining(['PRAGMA', 'REPLACE INTO']));
  });
});

describe('DB2 절차형 블록', () => {
  const db2 = getDialect('db2');
  const texts = (sql: string, dialect = db2) => splitStatements(sql, dialect).map((item) => item.text);

  it('프로시저 본문 안의 ; 에서 나누지 않는다', () => {
    const proc = 'create procedure ZT_META_PR(in x int) language sql begin insert into ZT_META_T (id, name) values (x, \'p\'); end';
    expect(texts(proc)).toEqual([proc]);
    expect(texts(`${proc}; select 1 from sysibm.sysdummy1`)).toEqual([proc, 'select 1 from sysibm.sysdummy1']);
  });

  it('제어문(END IF / END WHILE)과 CASE … END 를 블록 끝으로 보지 않는다', () => {
    const proc = 'create or replace procedure p1(in x int, out y int) language sql begin declare v int default 0; if x > 0 then set v = x; end if; '
      + 'while v < 10 do set v = case when v > 5 then v + 2 else v + 1 end; end while; set y = v; end';
    expect(texts(`${proc}; select 2`)).toEqual([proc, 'select 2']);
  });

  it('함수 · 트리거 · BEGIN 복합문도 한 문장이다', () => {
    const fn = 'create function f1(x int) returns int language sql begin atomic declare v int; set v = x + 1; return v; end';
    const tr = 'create trigger tr1 after insert on t1 referencing new as n for each row begin atomic update t1 set a = 1 where id = n.id; end';
    const block = 'begin declare v int; set v = 1; end';
    expect(texts([fn, tr, block, 'select 3'].join(';\n'))).toEqual([fn, tr, block, 'select 3']);
  });

  it('블록이 아닌 문장과 다른 방언은 그대로 나눈다', () => {
    expect(texts('create function f2(x int) returns int return x + 1; create table t (id int); select case when 1 = 1 then 1 end from t; select 4')).toHaveLength(4);
    expect(texts('begin; select 1; commit')).toEqual(['begin', 'select 1', 'commit']);
    expect(texts('create procedure p() begin select 1; end', getDialect('mysql'))).toHaveLength(2);
  });
});
