import './style.css';
import './pwa.css';
import { Game } from './game/game';
import { initInstallHint } from './pwa/installHint';
import { registerServiceWorker } from './pwa/registerServiceWorker';

const game = new Game();
game.start();

initInstallHint();
registerServiceWorker();

// Opt-in debug handle for automated checks: index.html?debug
if (new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __neonDodge?: Game }).__neonDodge = game;
}
