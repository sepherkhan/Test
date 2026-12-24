# Apply the six 1.0.2 patches

This branch, `release/1.0.2-patches`, stores the six patches and this runbook.
Base: `release/1.0.2-prep` at `43033352b5bd1331786b75e2f238125548af49e6`.

The proof run gave:

- Final commit: `1a0c02c0ad1abd9e4001f0a6bae08cd5567f1aed`
- Six-patch tree SHA: `d8dd30cf830f7ae052b15fc482c8b920b025c8f7`

A fresh run can give a different commit SHA because the commit records the author and date.
The tree SHA stays the same when the same six patches apply.

## Requirements

- Node 22 or newer. The proof used Node 24.22.1 and npm 11.19.1.
- Git.
- Internet access for `npm ci`.

## 1. Fresh clone and scratch branch

```bash
git clone --branch release/1.0.2-patches https://github.com/seperkhan/Test.git six-patch-proof
cd six-patch-proof
mkdir -p ../six-patches
cp plans/patches/*.patch ../six-patches/
git switch -c scratch/six-patch-runbook 43033352b5bd1331786b75e2f238125548af49e6
```

The copy step keeps the six patch files in `../six-patches/` after the switch.
The folder `plans/patches/` is not in commit `4303335`.

## 2. Apply the six patches in this order

Each patch is its own commit. Run these commands in order:

```bash
git apply --check ../six-patches/01-guard-test.patch
git apply ../six-patches/01-guard-test.patch
git add -A
git commit -m "test(legal): let filled legal values pass the guard test"
git status --porcelain

git apply --check ../six-patches/02-help-pages.patch
git apply ../six-patches/02-help-pages.patch
git add -A
git commit -m "fix(help): use live mode names and daily tries in help pages"
git status --porcelain

git apply --check ../six-patches/03-version-bump.patch
git apply ../six-patches/03-version-bump.patch
git add -A
git commit -m "chore(release): bump version from 1.0.1 to 1.0.2"
git status --porcelain

git apply --check ../six-patches/04-codemagic-release-check.patch
git apply ../six-patches/04-codemagic-release-check.patch
git add -A
git commit -m "ci(ios): run release string check in Codemagic"
git status --porcelain

git apply --check ../six-patches/05-automatic-signing.patch
git apply ../six-patches/05-automatic-signing.patch
git add -A
git commit -m "fix(ios): load signing files from Codemagic identities"
git status --porcelain

git apply --check ../six-patches/06-daily-free-box-odds.patch
git apply ../six-patches/06-daily-free-box-odds.patch
git add -A
git commit -m "fix(daily): show crate odds before the Free Box opens"
git status --porcelain
```

`git status --porcelain` must print nothing after each commit.
No patch should report a conflict.

The six patch files in `plans/patches/` are:

| Step | File | Commit message |
|---|---|---|
| 1 | `plans/patches/01-guard-test.patch` | `test(legal): let filled legal values pass the guard test` |
| 2 | `plans/patches/02-help-pages.patch` | `fix(help): use live mode names and daily tries in help pages` |
| 3 | `plans/patches/03-version-bump.patch` | `chore(release): bump version from 1.0.1 to 1.0.2` |
| 4 | `plans/patches/04-codemagic-release-check.patch` | `ci(ios): run release string check in Codemagic` |
| 5 | `plans/patches/05-automatic-signing.patch` | `fix(ios): load signing files from Codemagic identities` |
| 6 | `plans/patches/06-daily-free-box-odds.patch` | `fix(daily): show crate odds before the Free Box opens` |

## 3. Run every gate on the final tree

```bash
npm ci
npm run typecheck
npm run test:unit
npm run test:vitest
npm run build
npm run ios:precheck
npm run release:check; echo "exit=$?"
```

Expected results from the proof:

- `npm ci`: exit 0.
- `npm run typecheck`: exit 0.
- `npm run test:unit`: exit 0, 446 tests, 446 pass, 0 fail.
- `npm run test:vitest`: exit 0, 115 files passed, 1295 tests passed.
- `npm run build`: exit 0.
- `npm run ios:precheck`: exit 0. Last line:
  `IOS PRECHECK PASSED: app id com.rigbyplayz.neondodge; version 1.0.2; build 1; API key NEON_DODGE_ASC_KEY; device family iPhone-only.`
- `npm run release:check`: exit 1, with exactly 6 forbidden matches:
  `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html` and `dist/terms.html`.

Any other count for `release:check` is a stop.

## 4. Parse the Codemagic YAML

```bash
tmp=$(mktemp -d)
npm install --prefix "$tmp" yaml@2.9.1 --no-audit --no-fund
NODE_PATH="$tmp/node_modules" node -e "const Y=require('yaml'),fs=require('fs');const d=Y.parseDocument(fs.readFileSync('codemagic.yaml','utf8'));if(d.errors.length)process.exit(1);const w=d.toJS().workflows;console.log('YAML OK',Object.keys(w))"
```

Expected result: exit 0 and `YAML OK [ 'neon-dodge-ios' ]`.

## 5. Check the tree and keep the branch local

```bash
git status --porcelain
git rev-parse HEAD
git rev-parse HEAD^{tree}
```

`git status --porcelain` must print nothing.
`git rev-parse HEAD^{tree}` must print `d8dd30cf830f7ae052b15fc482c8b920b025c8f7`.
The proof commit was `1a0c02c0ad1abd9e4001f0a6bae08cd5567f1aed`.

Do not push or merge. The scratch branch stays local.
