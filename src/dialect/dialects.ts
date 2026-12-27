import type { SqlDialectDefinition } from '@t/index';
import { altibase } from './builtin/altibase';
import { clickhouse } from './builtin/clickhouse';
import { cubrid } from './builtin/cubrid';
import { db2 } from './builtin/db2';
import { derby } from './builtin/derby';
import { firebird } from './builtin/firebird';
import { h2 } from './builtin/h2';
import { hsqldb } from './builtin/hsqldb';
import { mariadb } from './builtin/mariadb';
import { mysql } from './builtin/mysql';
import { oracle } from './builtin/oracle';
import { postgresql } from './builtin/postgresql';
import { sqlite } from './builtin/sqlite';
import { sqlserver } from './builtin/sqlserver';
import { standard } from './builtin/standard';
import { tibero } from './builtin/tibero';
import { registerDialect } from './registry';

/*
 * 기본 방언. 방언 하나가 builtin/<id>.ts 파일 하나다. 새 기본 방언은 같은 모양의 파일을 만들고 아래 목록에 더한다.
 * 기능 조합은 daracl-sql-parser(Java)의 SqlDialectType 을 따랐고, CUBRID / Tibero 는 여기서 더했다.
 * DB2 / Derby / HSQLDB / SQLite / Firebird / ClickHouse / Altibase 는 Java 의 같은 이름 방언과 맞춘다.
 */

/** 기본 방언 정의(등록 순서). 물려받는 방언은 처음 쓸 때 해석하므로 순서는 읽기 쉽게 부모를 먼저 둔다 */
export const builtinDialects: readonly SqlDialectDefinition[] = [standard, h2, mysql, mariadb, postgresql, oracle, tibero, sqlserver, cubrid, db2, derby, hsqldb, sqlite, firebird, clickhouse, altibase];

let done = false;

/** 기본 방언을 등록한다(한 번만). 번들러가 지우지 않도록 index 에서 직접 부른다 */
export function registerBuiltinDialects(): void {
  if (done) return;
  done = true;
  builtinDialects.forEach((definition) => registerDialect(definition));
}
