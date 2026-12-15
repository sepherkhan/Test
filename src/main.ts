import './style.css';
import './onboarding.css';
import { Game } from './game/game';

const game = new Game();
game.start();

// Opt-in debug handle for automated checks: index.html?debug
if (new URLSearchParams(window.location.search).has('debug')) {
  (window as unknown as { __neonDodge?: Game }).__neonDodge = game;
}
