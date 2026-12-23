# Calm motion tests

Any new motion must use the same Reduce Motion check as the existing paths
(the `#app[data-reduce-motion='true']` / `prefers-reduced-motion: reduce` gate,
`engine.setReducedMotion`, `UI.setReducedMotion`, or the calm branch in `LootUI`).
New motion must pass the calm motion tests.

Use the helper in `tests/helpers/calmMotion.ts` to turn Reduce Motion and Calm Play
on for a test. Run the guard with `npm run test:vitest` (or `npm test` for all unit
tests). The calm guards live in `tests/calm-motion-guard.test.ts` and
`tests/calm-motion-controls.test.ts`.
