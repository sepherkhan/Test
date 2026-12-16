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

test('phone leaderboard rows keep a positive name column and keep actions inside the card', () => {
  const desktopRule = '.board-cols,\n.board-row {\n  grid-template-columns: 28px minmax(0, 1fr) 40px 68px auto;\n}';
  const desktopAt = css.indexOf(desktopRule);
  assert.notEqual(desktopAt, -1, 'desktop five-column row rule exists');

  const marker = '/* Phone leaderboard: keep rank, name, mode and score on line one; REPORT/BLOCK';
  const markerAt = css.indexOf(marker);
  assert.notEqual(markerAt, -1, 'phone leaderboard rule exists');
  assert.ok(markerAt > desktopAt, 'phone rule comes after the desktop rule so it wins the cascade');

  const phone = mediaBlock(css.slice(markerAt), '@media (max-width: 640px)');
  assert.notEqual(phone, '', 'phone leaderboard media block exists');

  // Four tracks: rank, flexible name, mode, score. No auto-sized action track can collapse the name.
  assert.match(phone, /\.board-cols,\s*\.board-row\s*\{[^}]*grid-template-columns:\s*16px minmax\(0, 1fr\) 32px 60px;/);
  assert.doesNotMatch(phone, /grid-template-columns:[^;]*auto/);
  assert.match(phone, /column-gap:\s*3px;/);
  assert.match(phone, /row-gap:\s*4px;/);

  // Actions move to a second line inside the row, spanning the name/mode/score columns.
  assert.match(phone, /\.board-row\s*\{[^}]*grid-template-areas:\s*'rank name level score'\s*'rank actions actions actions';/);
  assert.match(phone, /\.board-row\.is-me\s*\{[^}]*grid-template-areas:\s*'rank name level score';/);
  assert.match(phone, /\.board-row__actions\s*\{[^}]*grid-area:\s*actions;[^}]*justify-self:\s*end;[^}]*max-width:\s*100%;/);
  assert.doesNotMatch(phone, /\.board-row__actions\s*\{[^}]*display:\s*none/);
  assert.match(phone, /\.board-row__action\s*\{[^}]*min-height:\s*30px;/);

  // The name column can shrink; long names ellipsize instead of pushing other columns.
  assert.match(phone, /\.board-row__name\s*\{[^}]*grid-area:\s*name;[^}]*min-width:\s*0;/);
  assert.match(phone, /\.board-row__name-text\s*\{[^}]*min-width:\s*0;/);
  assert.match(css, /\.board-row__name-text\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;/);

  // Header columns line up with the row content.
  assert.match(phone, /\.board-cols\s*\{[^}]*padding:\s*0 14px;/);

  // The board markup keeps the four header labels and the row list.
  assert.match(html, /<div class="board-cols" aria-hidden="true">\s*<span>#<\/span><span>PLAYER<\/span><span>LEVEL<\/span><span>SCORE<\/span>\s*<\/div>/);
  assert.match(html, /<ol id="board-list" class="board-list" aria-label="Top scores"><\/ol>/);
});
