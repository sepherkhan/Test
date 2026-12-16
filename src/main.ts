import './style.css';
import './onboarding.css';
import './pwa.css';
import './share.css';
import './settings.css';
import { Game } from './game/game';
import { DEBUG_URL_HOOKS_ENABLED } from './config/flags';
import { initInstallHint } from './pwa/installHint';
import { registerServiceWorker } from './pwa/registerServiceWorker';

const game = new Game();
game.start();

initInstallHint();
registerServiceWorker();

// Development-only debug handle for automated checks: index.html?debug
// Production builds have DEBUG_URL_HOOKS_ENABLED = false, so this hook is gone.
if (DEBUG_URL_HOOKS_ENABLED && new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __neonDodge?: Game }).__neonDodge = game;
}
