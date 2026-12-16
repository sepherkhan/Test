/**
 * First-run onboarding copy and gating.
 *
 * A fresh save opens a whole-screen welcome cover. After the first tap, three short
 * beats explain level 1: move, dodge and collect. The player can skip the whole
 * tutorial with one tap. Completion is stored in the main save (`onboarded`), so a
 * returning player never sees the tutorial again.
 */

import type { SaveState } from './save';

export type OnboardingPhase = 'closed' | 'cover' | 'tutorial';
export type OnboardingBeatId = 'move' | 'dodge' | 'collect';

export interface OnboardingBeat {
  id: OnboardingBeatId;
  /** One short, calm line for this beat. */
  line: string;
}

export const ONBOARDING_LEVEL = 1;

export const ONBOARDING_BEATS: readonly OnboardingBeat[] = [
  { id: 'move', line: 'Move the orb with your thumb. Drag left or right.' },
  { id: 'dodge', line: 'Dodge the red blocks. Stay in the gap.' },
  { id: 'collect', line: 'Collect the glowing pickups. Gold stars add points.' },
];

export const ONBOARDING_COPY = {
  eyebrow: 'FIRST TIME HERE?',
  title: 'NEON DODGE',
  lead: 'Learn to play in 10 seconds.',
  start: 'TAP TO START',
  sub: 'Move. Dodge. Collect.',
  skip: 'SKIP',
  next: 'NEXT',
  play: 'PLAY',
  level: 'LEVEL 1',
} as const;

/** True only for a fresh save that has not completed or skipped onboarding. */
export function shouldShowOnboarding(save: Pick<SaveState, 'onboarded'>): boolean {
  return save.onboarded === false;
}

/** Label for the tutorial advance button on a given beat. */
export function onboardingNextLabel(index: number): string {
  return index >= ONBOARDING_BEATS.length - 1 ? ONBOARDING_COPY.play : ONBOARDING_COPY.next;
}
