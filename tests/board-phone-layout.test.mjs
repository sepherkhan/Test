import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
const html = readFileSync('index.html', 'utf8');

function mediaBlock(source, query) {
  const start = source.indexOf(query);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return '';
}

test('phone leaderboard rows keep a positive name column and a 44 px name menu inside the card', () => {
  // The UGC board rule at the end of the sheet wins over the older pass-d row rules.
  const marker = '/* Leaderboard rows: 56 px (64 px on iPad), rank 28 px, 44 px menu. */';
  const markerAt = css.indexOf(marker);
  assert.notEqual(markerAt, -1, 'UGC leaderboard rule exists');
  const board = css.slice(markerAt);
  assert.match(board, /\.board-cols,\s*\.board-row\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*28px minmax\(0, 1fr\) auto 44px;/);
  assert.match(board, /\.board-row__name\s*\{[^}]*min-width:\s*0;/);
  assert.match(board, /\.board-row__name-text\s*\{[^}]*min-width:\s*0;[^}]*overflow:\s*visible;[^}]*text-overflow:\s*clip;[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;/);
  assert.match(board, /\.row-menu-btn\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
  assert.match(board, /\.row-menu-btn\[hidden\]\s*\{[^}]*display:\s*none !important;/);
  assert.ok(board.includes('grid-template-areas: none;'), 'old phone action-grid areas are cleared for the menu layout');

  // The board markup keeps rank, player and score headers plus the row list.
  assert.match(html, /<div class="board-cols" aria-hidden="true">\s*<span>#<\/span><span>PLAYER<\/span><span>SCORE<\/span><span><\/span>\s*<\/div>/);
  assert.match(html, /<ol id="board-list" class="board-list" aria-label="Top scores"><\/ol>/);
});
