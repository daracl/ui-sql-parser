import { at, kinds, tableNames } from './helpers';

describe('SELECT 자동완성', () => {
  test('문 시작에는 시작 키워드', () => {
    expect(at('|').keywords).toEqual(expect.arrayContaining(['SELECT', 'INSERT INTO', 'UPDATE', 'DELETE FROM', 'WITH']));
    expect(at('select 1; |').keywords).toContain('SELECT');
    expect(at('sel|')).toMatchObject({ prefix: 'sel', replaceStart: 0 });
    expect(at('sel|').keywords).toContain('SELECT');
  });

  test('select 뒤는 컬럼, 목록 뒤는 FROM', () => {
    expect(kinds(at('select |'))).toEqual(['column']);
    expect(kinds(at('select a, |'))).toEqual(['column']);
    expect(at('select a |').keywords[0]).toBe('FROM');
    expect(at('select * |').keywords[0]).toBe('FROM');
    expect(at('select a |').names).toEqual([]);
  });

  test('from / join 뒤는 테이블', () => {
    expect(kinds(at('select * from |'))).toEqual(['table']);
    expect(kinds(at('select * from TB|'))).toEqual(['table']);
    expect(at('select * from TB|').prefix).toBe('TB');
    expect(kinds(at('select * from A, |'))).toEqual(['table']);
    expect(kinds(at('select * from A a join |'))).toEqual(['table']);
    expect(kinds(at('select * from A a left outer join |'))).toEqual(['table']);
    expect(at('select * from A a left |').keywords.sort()).toEqual(['JOIN', 'OUTER']);
  });

  test('테이블 뒤는 다음 절', () => {
    const keywords = at('select * from A a |').keywords;
    expect(keywords[0]).toBe('WHERE');
    expect(keywords).toEqual(expect.arrayContaining(['JOIN', 'LEFT JOIN', 'GROUP BY', 'ORDER BY', 'UNION']));
    expect(keywords.indexOf('WHERE')).toBeLessThan(keywords.indexOf('JOIN'));
    expect(at('select * from A a join B b |').keywords.slice(0, 2)).toEqual(['ON', 'USING']);
  });

  test('where / on / group by / order by 는 컬럼, 조건 뒤는 AND / OR', () => {
    expect(kinds(at('select * from A a where |'))).toEqual(['column']);
    expect(kinds(at('select * from A a join B b on |'))).toEqual(['column']);
    expect(kinds(at('select * from A where x = |'))).toEqual(['column']);
    expect(kinds(at('select * from A where x = 1 and |'))).toEqual(['column']);
    expect(kinds(at('select * from A group by |'))).toEqual(['column']);
    expect(kinds(at('select * from A order by x, |'))).toEqual(['column']);
    expect(at('select * from A where x |').keywords.slice(0, 2)).toEqual(['IS NULL', 'IS NOT NULL']);
    expect(at('select * from A where x = 1 |').keywords.slice(0, 2)).toEqual(['AND', 'OR']);
    expect(at('select * from A where x = 1 |').keywords).toEqual(expect.arrayContaining(['GROUP BY', 'ORDER BY']));
    expect(at('select * from A order by x |').keywords.slice(0, 2)).toEqual(['ASC', 'DESC']);
    expect(at('select * from A where x is |').keywords).toEqual(expect.arrayContaining(['NOT', 'NULL']));
  });

  test('쓸 수 있는 테이블과 별칭(커서 뒤의 FROM 포함)', () => {
    expect(tableNames(at('select | from TB_BOARD b join MENU m on m.id = b.id'))).toEqual(['TB_BOARD b', 'MENU m']);
    expect(tableNames(at('select * from TB_BOARD b where |'))).toEqual(['TB_BOARD b']);
    expect(tableNames(at('select * from PUBLIC.MENU as m where |'))).toEqual(['MENU m']);
    expect(at('select * from PUBLIC.MENU as m where |').tables[0]).toMatchObject({ schema: 'PUBLIC', name: 'MENU', alias: 'm' });
    expect(tableNames(at('select * from A a, B bb, "C d" where |'))).toEqual(['A a', 'B bb', 'C d']);
  });

  test('한정자: 별칭. / 스키마.', () => {
    expect(at('select b.| from TB_BOARD b').names).toEqual([{ kind: 'column', qualifier: ['b'] }]);
    expect(at('select b.ti| from TB_BOARD b')).toMatchObject({ prefix: 'ti', names: [{ kind: 'column', qualifier: ['b'] }] });
    expect(at('select * from PUBLIC.|').names).toEqual([{ kind: 'table', qualifier: ['PUBLIC'] }]);
    expect(at('select PUBLIC.MENU.| from PUBLIC.MENU').names).toEqual([{ kind: 'column', qualifier: ['PUBLIC', 'MENU'] }]);
  });

  test('서브쿼리는 자기 범위가 먼저, 바깥 범위가 다음', () => {
    const inner = at('select * from A a where a.id in (select b.id from B b where |)');
    expect(tableNames(inner)).toEqual(['B b', 'A a']);
    expect(kinds(inner)).toEqual(['column']);
    // 닫힌 서브쿼리의 테이블은 보이지 않는다
    expect(tableNames(at('select * from A a where a.id in (select id from B b) and |'))).toEqual(['A a']);
    expect(at('select * from A a where a.id in (select id from B b) |').keywords.slice(0, 2)).toEqual(['AND', 'OR']);
    // 서브쿼리 안의 커서 뒤 FROM 은 서브쿼리 범위에 들어간다
    expect(tableNames(at('select * from A a where exists (select | from B b where b.id = a.id)'))).toEqual(['B b', 'A a']);
    expect(at('select * from A where id in (|').keywords).toContain('SELECT');
  });

  test('FROM 의 서브쿼리와 CTE 는 내보내는 컬럼을 안다', () => {
    const derived = at('select | from (select id, name as nm, count(*) cnt from A) t');
    expect(derived.tables[0]).toEqual({ kind: 'subquery', name: '', alias: 't', columns: ['id', 'nm', 'cnt'] });
    const cte = at('with recent as (select id, title from TB_BOARD), top3 (a, b) as (select 1, 2) select * from recent r join top3 t on |');
    expect(cte.ctes.map((item) => item.name)).toEqual(['recent', 'top3']);
    expect(cte.tables).toEqual([
      { kind: 'cte', name: 'recent', alias: 'r', columns: ['id', 'title'] },
      { kind: 'cte', name: 'top3', alias: 't', columns: ['a', 'b'] },
    ]);
    // 커서 뒤의 FROM 에 쓴 CTE 도 컬럼을 안다
    expect(at('with recent as (select id, title from TB_BOARD) select r.| from recent r').tables).toEqual([{ kind: 'cte', name: 'recent', alias: 'r', columns: ['id', 'title'] }]);
    expect(kinds(at('with x as (select |'))).toEqual(['column']);
    expect(at('with x as (select 1) |').keywords).toEqual(expect.arrayContaining(['SELECT']));
    const inFrom = at('select * from (select id, name as nm from A) t where |');
    expect(inFrom.tables[0]).toEqual({ kind: 'subquery', name: '', alias: 't', columns: ['id', 'nm'] });
  });

  test('CASE / 함수 / 집합 연산 안에서도 자리를 안다', () => {
    expect(kinds(at('select case when | from A'))).toEqual(['column']);
    expect(at('select case when a = 1 | from A').keywords).toEqual(expect.arrayContaining(['THEN', 'AND', 'OR']));
    expect(at('select case when a = 1 then 2 | from A').keywords).toEqual(expect.arrayContaining(['WHEN', 'ELSE', 'END']));
    expect(kinds(at('select count(| from A'))).toEqual(['column']);
    expect(kinds(at('select coalesce(a, | from A'))).toEqual(['column']);
    expect(at('select row_number() |').keywords).toContain('OVER');
    expect(kinds(at('select row_number() over (partition by | from A'))).toEqual(['column']);
    expect(at('select a from A union |').keywords).toEqual(expect.arrayContaining(['ALL', 'SELECT']));
    expect(kinds(at('select a from A union all select | from B'))).toEqual(['column']);
    expect(tableNames(at('select a from A union all select | from B'))).toEqual(['B']);
    expect(kinds(at('select cast(a as |'))).toEqual(['type']);
  });

  test('문자열 / 주석 안에서는 후보가 없다', () => {
    expect(at('select * from A where x = \'ab|c\'')).toMatchObject({ inLiteral: true, names: [], keywords: [] });
    expect(at('select * from A -- where |')).toMatchObject({ inLiteral: true });
    expect(at('select * from A /* x | */ where')).toMatchObject({ inLiteral: true });
    expect(at('select * from A where x = \'from \' and |')).toMatchObject({ inLiteral: false });
    expect(kinds(at('select * from A where x = \'from \' and |'))).toEqual(['column']);
    expect(kinds(at('select * from A -- where\n join |'))).toEqual(['table']);
  });

  test('여러 문장이면 커서가 있는 문장만 본다', () => {
    const result = at('select * from A a; select * from B b where |; select * from C c');
    expect(tableNames(result)).toEqual(['B b']);
    expect(at('select * from A;\n|').keywords).toContain('SELECT');
  });

  test('문법 분석이 안 되면 토큰으로 어림한다', () => {
    const broken = at('select * frm A a where |');
    expect(broken.recovered).toBe(true);
    expect(kinds(broken)).toEqual(['column']);
    const tables = at('select ))) from TB_BOARD b where |');
    expect(tables.recovered).toBe(true);
    expect(tableNames(tables)).toEqual(['TB_BOARD b']);
  });
});

describe('INSERT / UPDATE / DELETE / MERGE 자동완성', () => {
  test('insert', () => {
    expect(at('insert |').keywords).toEqual(['INTO']);
    expect(kinds(at('insert into |'))).toEqual(['table']);
    expect(at('insert into MENU |').keywords.slice(0, 1)).toEqual(['VALUES']);
    expect(at('insert into MENU |').keywords).toEqual(expect.arrayContaining(['VALUES', 'SELECT']));
    expect(at('insert into MENU (|')).toMatchObject({ names: [{ kind: 'column', qualifier: [] }] });
    expect(tableNames(at('insert into MENU (|'))).toEqual(['MENU']);
    expect(kinds(at('insert into MENU (A, |'))).toEqual(['column']);
    expect(at('insert into MENU (A, B) |').keywords[0]).toBe('VALUES');
    expect(kinds(at('insert into MENU (A, B) values (|'))).toEqual(['value']);
    expect(kinds(at('insert into MENU (A, B) values (\'x\', |'))).toEqual(['value']);
    expect(kinds(at('insert into MENU (A) select | from OTHER'))).toEqual(['column']);
    expect(tableNames(at('insert into MENU (A) select | from OTHER o'))).toEqual(['OTHER o', 'MENU']);
  });

  test('update', () => {
    expect(kinds(at('update |'))).toEqual(['table']);
    expect(at('update MENU |').keywords[0]).toBe('SET');
    expect(kinds(at('update MENU set |'))).toEqual(['column']);
    expect(tableNames(at('update MENU m set |'))).toEqual(['MENU m']);
    expect(kinds(at('update MENU set A = |'))).toEqual(['value']);
    expect(at('update MENU set A = 1 |').keywords).toContain('WHERE');
    expect(kinds(at('update MENU set A = 1, |'))).toEqual(['column']);
    expect(kinds(at('update MENU set A = 1 where |'))).toEqual(['column']);
    expect(at('update MENU set A = 1 where B = 2 |').keywords.slice(0, 2)).toEqual(['AND', 'OR']);
  });

  test('delete', () => {
    expect(at('delete |').keywords).toEqual(['FROM']);
    expect(kinds(at('delete from |'))).toEqual(['table']);
    expect(at('delete from MENU |').keywords).toContain('WHERE');
    expect(kinds(at('delete from MENU where |'))).toEqual(['column']);
    expect(tableNames(at('delete from MENU where |'))).toEqual(['MENU']);
  });

  test('merge', () => {
    expect(kinds(at('merge into |', 'oracle'))).toEqual(['table']);
    expect(at('merge into T t |', 'oracle').keywords).toContain('USING');
    expect(at('merge into T t using S s |', 'oracle').keywords[0]).toBe('ON');
    const matched = at('merge into T t using S s on (t.id = s.id) when matched then update set |', 'oracle');
    expect(kinds(matched)).toEqual(['column']);
    expect(tableNames(matched)).toEqual(['T t', 'S s']);
    expect(at('merge into T t using S s on (t.id = s.id) when |', 'oracle').keywords).toEqual(expect.arrayContaining(['NOT', 'MATCHED']));
    expect(kinds(at('merge into T t using S s on (t.id = s.id) when not matched then insert (|', 'oracle'))).toEqual(['column']);
  });

  test('DDL', () => {
    expect(kinds(at('truncate table |'))).toEqual(['table']);
    expect(kinds(at('drop table |'))).toEqual(['table']);
    expect(kinds(at('alter table |'))).toEqual(['table']);
    expect(at('alter table MENU |').keywords).toEqual(expect.arrayContaining(['ADD', 'DROP']));
    expect(kinds(at('alter table MENU drop column |'))).toEqual(['column']);
    expect(kinds(at('create index IX on |'))).toEqual(['table']);
    expect(kinds(at('create index IX on MENU (|'))).toEqual(['column']);
    expect(kinds(at('create view V as select | from MENU'))).toEqual(['column']);
    // 새로 짓는 이름에는 후보가 없다
    expect(at('create table |')).toMatchObject({ names: [], keywords: ['IF NOT EXISTS'] });
  });
});
