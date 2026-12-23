# Clean room step 2 - Dist audit

Rehearsal build at `19c5f1f7685f5710ec465851ea79c0f07d092f0c` (`feature/release-merge`). `dist` had 42 files. The file hashes in `dist` change between builds; the file list and asset names below belong to that rehearsal head. The current release head is `b0dcab1`, and current build and gate results are in `docs/RELEASE-GATE-1.0.1.md`.

## Files in dist

```text
dist/.vite/manifest.json
dist/apple-touch-icon.png
dist/assets/chunk-01-DxXLi2Rn.js
dist/assets/chunk-02-nL5o__Cm.js
dist/assets/chunk-03-CoYO0E6N.js
dist/assets/chunk-04-BIJKfR5U.js
dist/assets/chunk-05-BLljXv9p.js
dist/assets/chunk-06-B_82iQ6a.js
dist/assets/chunk-07-BUFT5UTj.css
dist/assets/chunk-07-BnZTxT0x.js
dist/favicon.svg
dist/fixtures/golden.json
dist/icons/icon-1024.png
dist/icons/icon-120.png
dist/icons/icon-152.png
dist/icons/icon-167.png
dist/icons/icon-180.png
dist/icons/icon-192.png
dist/icons/icon-512.png
dist/index.html
dist/legal/privacy.html
dist/legal/privacy.zh.html
dist/legal/terms.html
dist/legal/terms.zh.html
dist/manifest.webmanifest
dist/privacy.html
dist/splash/apple-splash-1125x2436.png
dist/splash/apple-splash-1170x2532.png
dist/splash/apple-splash-1242x2688.png
dist/splash/apple-splash-1284x2778.png
dist/splash/apple-splash-1290x2796.png
dist/splash/apple-splash-1536x2048.png
dist/splash/apple-splash-1620x2160.png
dist/splash/apple-splash-1640x2360.png
dist/splash/apple-splash-1668x2388.png
dist/splash/apple-splash-2048x2732.png
dist/splash/apple-splash-2732x2732.png
dist/splash/apple-splash-750x1334.png
dist/splash/apple-splash-828x1792.png
dist/support.html
dist/sw.js
dist/terms.html
```

## Search terms

Searched every text file in `dist` for: `CONTACT_EMAIL`, `GOVERNING_LAW`, `TODO`, `FIXME`, `lorem`, `example.com`, and empty `href` (`href=""`, `href=''`, `href=` with no value). `TODO`, `FIXME`, `lorem`, `example.com` and `href` were searched without case.

## Hits

| File | Term | Count |
| --- | --- | --- |
| `dist/privacy.html` | `CONTACT_EMAIL` | 1 |
| `dist/privacy.html` | `GOVERNING_LAW` | 1 |
| `dist/support.html` | `CONTACT_EMAIL` | 1 |
| `dist/support.html` | `GOVERNING_LAW` | 1 |
| `dist/terms.html` | `CONTACT_EMAIL` | 1 |
| `dist/terms.html` | `GOVERNING_LAW` | 1 |

Total: 6 hits, all in the 3 legal pages.

- `TODO`: 0 hits.
- `FIXME`: 0 hits.
- `lorem`: 0 hits.
- `example.com`: 0 hits.
- Empty `href`: 0 hits.

Only the 6 known legal placeholders appear. No other placeholder text is in the fresh build output.
