---
name: verify
description: 이 프로젝트(@daracl/sql-parser)의 변경을 테스트 · 타입 체크 · 린트 · 임시 사본 빌드로 검증한다. 코드를 수정한 뒤 확인하거나, 빌드 가능 여부 · 배포 전 점검을 요청받았을 때 사용한다.
---

# 변경 검증

`$ARGUMENTS` 가 있으면 검증 범위(예: `test`, `build`, 테스트 이름)로 본다. 없으면 아래를 모두 실행한다.

## 1. 먼저 상태 확인

```bash
git status
git diff --stat
```

무엇이 바뀌었는지 보고, `src/` 를 고쳤는데 `test/` · `README.md` 가 그대로면 `CLAUDE.md` 의 "변경할 때 함께 고칠 곳" 표와 맞춰 본다.

## 2. 실행

| 단계 | 명령 | 기준 |
| --- | --- | --- |
| 단위 테스트 | `pnpm run test` | 전부 통과 |
| 타입 체크 | `pnpm run typecheck` | 오류 0 |
| 린트 | `pnpm run lint` | 오류 0 (`no-console` 경고는 내용을 보고) |
| 빌드 | `node ../ui-common-harness/scripts/temp-build.mjs ui-sql-parser -- pnpm run build` | 종료 코드 0, dist 16개 파일 |
| 기준 점검 (선택) | `node ../ui-common-harness/scripts/check-standards.mjs ui-sql-parser` | 필수 위반 0 |

- 일부 테스트만: `pnpm exec jest test/complete.test.ts -t "merge"`.
- 빌드는 **임시 사본**에서 한다. `pnpm run build` 를 프로젝트 안에서 직접 돌리면 `dist/` 를 지우고 다시 만든다. 사용자가 실제 `dist` 갱신을 원할 때만 직접 실행한다.
- `../ui-common-harness` 가 없으면 빌드 단계는 사용자에게 직접 빌드해도 되는지 묻거나 "검증하지 못함"으로 보고한다.
- `pnpm run dev`(서버)는 실행하지 않는다.
- `lint:fix` 는 관계없는 파일까지 고칠 수 있다. 실행했다면 `git diff --stat` 으로 범위를 확인한다.

## 3. 빌드 결과에서 볼 것

- ES `index.js` / `index.min.js`, CJS `index.cjs` / `index.min.cjs`, UMD `daracl.sqlparser.umd.js` / `daracl.sqlparser.min.umd.js`, 그리고 `index.d.ts` 와 폴더별 선언 파일.
- 선언 파일에 `@/` · `@t/` 별칭이 남아 있으면 `tsc-alias` 단계가 실패한 것이다 (`--keep` 으로 임시 폴더를 남겨 확인).
- 공개 API 를 더했다면 `index.d.ts` 에 나오는지 확인한다.

## 4. 실패했을 때

- 원인이 **이번 변경**인지 **기존 상태 / 환경**인지 구분한다. `git stash` 는 쓰지 않는다. 실패한 테스트가 건드리지 않은 영역이면 변경 전 커밋의 결과를 `git log` / `git show` 로 확인한다.
- 키워드 순서 단언(`keywords[0]`, `indexOf` 비교)이 깨졌으면 `Parser.ts` 의 `KEYWORD_PRIORITY` 와 `kw()` 호출 순서를 본다. 테스트를 고쳐서 맞추기 전에 순서 변화가 의도인지 사용자에게 확인한다.
- `recovered` 가 예상과 다르면 커서 앞에서 `SqlSyntaxError` 가 났거나 `skipRest()` 로 빠진 것이다.

## 5. 보고

- 실행한 명령과 결과(통과 / 실패 / 건수)를 표로 정리한다.
- **검증하지 못한 것**과 이유를 반드시 적는다 (하네스 없음, 도구 미설치, 브라우저에서의 UMD 동작은 직접 확인할 수 없음).
