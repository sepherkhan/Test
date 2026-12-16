/**
 * First-run onboarding compatibility facade.
 * The new flow lives in `firstRun.ts`: the old welcome cover is replaced by
 * three tutorial beats inside level 1.
 */

import { isTutorialDone, ONBOARDING_BEATS, ONBOARDING_LEVEL, TUTORIAL_BEATS } from './firstRun';
import type { SaveState } from './save';

export type OnboardingPhase = 'closed' | 'tutorial';
export type OnboardingBeatId = 'turn' | 'slow' | 'dodge';

export { ONBOARDING_BEATS, ONBOARDING_LEVEL, TUTORIAL_BEATS };

/** True only for a fresh save that has not completed or skipped the tutorial. */
export function shouldShowOnboarding(save: Pick<SaveState, 'onboarded'>): boolean {
  return save.onboarded === false && !isTutorialDone(save);
}
