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
    registerDialect({ id: 'db2', name: 'DB2', extends: 'standard', aliases: ['DB2 UDB'], features: { limitOffset: false, fetchFirst: true }, functions: ['VALUE'], startKeywords: ['VALUES'] });
    expect(getDialect('db2 udb').id).toBe('db2');
    expect(getDialect('db2').functions).toContain('VALUE');
    expect(at('|', 'db2').keywords).toContain('VALUES');
    expect(at('select * from A order by x |', 'db2').keywords).toContain('FETCH');
    expect(at('select * from A order by x |', 'db2').keywords).not.toContain('LIMIT');
    expect(kinds(at('select * from A a where |', 'db2'))).toEqual(['column']);
  });

  test('다른 방언을 물려받고 일부만 바꾼다', () => {
    registerDialect({ id: 'altibase', extends: 'oracle', features: { limitOffset: true }, reserved: ['LIMIT'] });
    expect(at('select * from A order by x |', 'altibase').keywords).toEqual(expect.arrayContaining(['LIMIT', 'FETCH']));
    expect(at('select * from A where x = 1 |', 'altibase').keywords).toContain('CONNECT BY');
    expect(getDialect('altibase').functions).toContain('NVL');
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
