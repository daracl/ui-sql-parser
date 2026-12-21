import { defineDialect } from '../registry';

export const mariadb = defineDialect({
  id: 'mariadb',
  name: 'MariaDB',
  extends: 'mysql',
  // MariaDB 10.5+ : DELETE / INSERT … RETURNING, 10.6+ : OFFSET … FETCH FIRST
  features: { returning: true, fetchFirst: true, offsetRows: true },
});
