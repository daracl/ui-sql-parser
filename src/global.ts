import { complete, parse } from './complete';
import { registerBuiltinDialects } from './dialect/dialects';
import { defineDialect, dialectIds, getDialect, hasDialect, registerDialect } from './dialect/registry';
import { tokenize } from './lexer/Lexer';
import { splitStatements, statementAt } from './util/statements';

registerBuiltinDialects();

// 브라우저 전역에 등록(script 태그로 쓸 때): window.Daracl.sqlParser.complete(…)
declare global {
  interface Window {
    Daracl?: any;
  }
}

if (typeof window !== 'undefined') {
  window.Daracl = window.Daracl || {};
  window.Daracl.sqlParser = { complete, parse, tokenize, splitStatements, statementAt, registerDialect, defineDialect, getDialect, hasDialect, dialectIds };
}
