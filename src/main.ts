import './style.css';
import './onboarding.css';
import './pwa.css';
import './polish.css';
import './firstRun.css';
import './share.css';
import './settings.css';
import './news.css';
import './calmTour.css';
import './oneThumb.css';
import './backgroundThemes.css';
import { Game } from './game/game';
import { DEBUG_URL_HOOKS_ENABLED } from './config/flags';
import { registerServiceWorker } from './pwa/registerServiceWorker';

// Hold the What's New card until the update-prompt check settles: onboarding, then
// any update prompt, then the card.
const game = new Game({ waitForUpdateCheck: true });
game.start();

if ('serviceWorker' in navigator) {
  registerServiceWorker(() => game.releaseNewsAfterUpdateCheck());
} else {
  game.releaseNewsAfterUpdateCheck();
}

// Development-only debug handle for automated checks: index.html?debug
// Production builds have DEBUG_URL_HOOKS_ENABLED = false, so this hook is gone.
if (DEBUG_URL_HOOKS_ENABLED && new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __neonDodge?: Game }).__neonDodge = game;
}
