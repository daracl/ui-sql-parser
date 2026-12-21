import { registerBuiltinDialects } from './dialect/dialects';

export type { ParseResult } from './complete';
export { complete, parse } from './complete';
export { defineDialect, dialectIds, getDialect, hasDialect, registerDialect } from './dialect/registry';
export { tokenize, unquote } from './lexer/Lexer';
export { SqlSyntaxError } from './parser/Parser';
export type * from './types';
export { splitStatements, statementAt } from './util/statements';

registerBuiltinDialects();
