# npm 자동 배포와 GitHub Release

`workflows/publish-npm.yml` 하나가 npm 배포와 GitHub Release 를 함께 맡는다.

## 언제 무엇을 하는가

`master` 에 `package.json` 이 바뀐 push 가 들어오면(또는 Actions 화면에서 직접 실행하면) 다음 순서로 동작한다.

1. **check** — `package.json` 의 `name@version` 이 npm 에 있는지, `v<version>` GitHub Release 가 있는지 확인한다. 직전 커밋과 비교하지 않고 **실제로 게시됐는지**로 판단하므로, 여러 커밋을 한 번에 push 해도 버전 변경을 놓치지 않는다.
2. **publish** — npm 에 없는 버전일 때만 실행한다. Node.js 24, pnpm(`packageManager` 버전), npm 11 환경에서 `pnpm install --frozen-lockfile` → `typecheck` → `lint` → `test --runInBand` → `build` → `npm pack --dry-run`(배포 파일 목록 기록) → `npm publish` 순서로 실행한다. 하나라도 실패하면 배포하지 않는다. `prepublishOnly` 의 중복 빌드는 `--ignore-scripts` 로 생략한다.
3. **release** — npm 배포가 성공했거나 이미 배포된 버전이고 Release 가 없을 때 `v<version>` 태그와 Release 를 만든다. 노트는 GitHub 자동 생성(`--generate-notes`)을 쓴다. npm 배포가 실패하면 Release 를 만들지 않는다.

- `1.0.0-beta.1` 처럼 `-` 가 붙은 선행 버전은 npm `next` 태그로 배포하고 Release 를 prerelease 로 표시한다. 정식 버전은 `latest` 로 배포한다.
- 버전을 바꾸지 않은 push 는 check 만 돌고 publish · release 는 건너뛴다.
- 실패한 실행은 원인을 고친 뒤 **다시 실행**하거나 Actions → *Publish to npm and GitHub Release* → *Run workflow* 로 다시 시도한다. 이미 끝난 단계(배포된 버전, 만들어진 Release)는 건너뛴다.
- CI 는 `--frozen-lockfile` 로 설치하므로 의존성을 바꾸면 `pnpm-lock.yaml` 을 함께 커밋한다.

## 최초 배포 (패키지가 npm 에 아직 없을 때)

`@daracl/sql-parser` 는 아직 npm 에 게시된 적이 없다. Trusted Publisher 는 **이미 있는 패키지**의 설정 화면에서만 등록할 수 있으므로 첫 배포는 둘 중 하나로 한다.

- **토큰으로 첫 배포**: 아래 "대안: NPM_TOKEN" 을 설정하고 버전을 올려 push 한다. 배포 뒤 Trusted Publisher 를 등록하고 `NPM_AUTH_MODE` 변수와 토큰을 지운다.
- **수동 첫 배포**: 로컬에서 `pnpm run build` 후 `npm publish --access public` 으로 한 번 배포한 뒤 Trusted Publisher 를 등록한다. 이 경우 Actions 를 다시 실행하면 publish 는 건너뛰고 Release 만 만든다.

## 권장: Trusted Publishing (OIDC)

1. npmjs.com 의 `@daracl/sql-parser` 패키지 **Settings → Trusted Publisher** 에서 GitHub Actions 를 고른다.
2. organization/user `daracl`, repository `ui-sql-parser`, workflow filename `publish-npm.yml` 을 등록한다. environment 는 쓰지 않으므로 비워 둔다.
3. 저장소 변수 `NPM_AUTH_MODE` 는 지우거나 `oidc` 로 둔다. `NPM_TOKEN` 은 필요 없다.
4. 쓰지 않는 배포 토큰은 폐기하고, 패키지 설정에서 토큰 배포 차단을 고를 수 있다.

Node.js 24 와 npm 11 은 OIDC 최소 요구사항(Node.js 22.14.0, npm 11.5.1)을 충족한다. OIDC 가 실패해도 토큰으로 자동 재시도하지 않는다. 저장소 · workflow 이름과 npm 등록 정보를 먼저 확인한다.

공식 안내: https://docs.npmjs.com/trusted-publishers/

## 대안: NPM_TOKEN

Trusted Publishing 을 쓸 수 없을 때(최초 배포 포함)만 설정한다.

1. npm 에서 `@daracl` scope 에 쓰기 권한이 있는 granular access token 을 발급한다. 2FA · 토큰 배포 정책이 비대화형 배포를 허용해야 한다.
2. 저장소 **Settings → Secrets and variables → Actions → Secrets** 에 `NPM_TOKEN` 을 등록한다.
3. 같은 화면 **Variables** 에 `NPM_AUTH_MODE=token` 을 등록한다.

토큰은 publish 단계에만 전달된다.

## Release 권한

release job 은 기본 `GITHUB_TOKEN` 에 `contents: write` 를 주어 태그와 Release 를 만든다. 저장소 **Settings → Actions → General → Workflow permissions** 가 읽기 전용이어도 job 단위 권한으로 동작하지만, organization 정책이 쓰기를 막으면 실패한다.
