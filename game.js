'use strict';
const readline = require('readline');

// ── ANSI colours ──────────────────────────────────────────────────
const A = {
  reset:  '\x1b[0m',  bold:   '\x1b[1m',  dim:    '\x1b[2m',
  green:  '\x1b[32m', bgreen: '\x1b[92m', red:    '\x1b[31m',
  bred:   '\x1b[91m', blue:   '\x1b[94m', yellow: '\x1b[33m',
  white:  '\x1b[97m',
};
const $ = (a, t) => A[a] + t + A.reset;

// ── Constants ─────────────────────────────────────────────────────
const SZ = 10;
const LETTERS = 'ABCDEFGHIJ'.split('');
const FLEET = [
  { id: 'carrier',    name: 'Carrier',    len: 5 },
  { id: 'battleship', name: 'Battleship', len: 4 },
  { id: 'cruiser',    name: 'Cruiser',    len: 3 },
  { id: 'submarine',  name: 'Submarine',  len: 3 },
  { id: 'destroyer',  name: 'Destroyer',  len: 2 },
];
const [EMPTY, SHIP, HIT, MISS, SUNK] = [0, 1, 2, 3, 4];

// ── Game state ────────────────────────────────────────────────────
let pb, ab, pFleet, aFleet;
let aiFired, aiMode, aiQ, aiStack;
let pShots, pHits, eShots, eHits;
let msg;

const freshBoard = () =>
  Array.from({ length: SZ }, () => new Array(SZ).fill(EMPTY));

function reset() {
  pb = freshBoard(); ab = freshBoard();
  pFleet = []; aFleet = [];
  aiFired = new Set(); aiMode = 'hunt'; aiQ = []; aiStack = [];
  pShots = pHits = eShots = eHits = 0; msg = '';
}

// ── Random fleet placement ────────────────────────────────────────
function fillRandom(board) {
  const out = [];
  for (const s of FLEET) {
    for (let tries = 0; tries < 2000; tries++) {
      const v  = Math.random() < 0.5;
      const sr = Math.floor(Math.random() * SZ);
      const sc = Math.floor(Math.random() * SZ);
      const cells = []; let ok = true;
      for (let i = 0; i < s.len; i++) {
        const rr = v ? sr + i : sr, cc = v ? sc : sc + i;
        if (rr >= SZ || cc >= SZ || board[rr][cc] !== EMPTY) { ok = false; break; }
        cells.push({ r: rr, c: cc });
      }
      if (ok) {
        cells.forEach(({ r, c }) => board[r][c] = SHIP);
        out.push({ ...s, cells, hits: 0, sunk: false });
        break;
      }
    }
  }
  return out;
}

// ── Screen rendering ──────────────────────────────────────────────
function cellChar(v, isPlayer, reveal) {
  if (v === EMPTY) return $('dim', '.');
  if (v === SHIP)  return isPlayer ? $('green', 'S') : (reveal ? $('yellow', 'S') : $('dim', '.'));
  if (v === HIT)   return $('red',   'X');
  if (v === MISS)  return $('blue',  'O');
  if (v === SUNK)  return $('bred',  '#');
}

function fleetLine(fleet) {
  return fleet.map(s =>
    (s.sunk ? $('bred', '[X]') : $('bgreen', '[~]')) + ' ' + s.name + '(' + s.len + ')'
  ).join('  ');
}

function draw(reveal = false) {
  process.stdout.write('\x1b[2J\x1b[H');

  console.log($('bgreen', $('bold', '  +----------------------------+')));
  console.log($('bgreen', $('bold', '  |      ** BATTLESHIPS **     |')));
  console.log($('bgreen', $('bold', '  +----------------------------+')));
  console.log();

  //  Board labels:  left=23 chars, gap=4, right
  console.log(
    $('bgreen', '  YOUR WATERS          ') + '    ' + $('bred', '  ENEMY WATERS')
  );

  //  Column headers: '   A B C D E F G H I J' = 22 visible chars; gap=5
  const hdr = '   ' + LETTERS.map(x => $('dim', x)).join(' ');
  console.log(hdr + '     ' + hdr);

  //  Grid rows: row-label(3) + 10 cells × 2 = 23 visible chars each; gap=4
  for (let r = 0; r < SZ; r++) {
    const rn = String(r + 1).padStart(2);
    let L = $('dim', rn) + ' ';
    let R = $('dim', rn) + ' ';
    for (let c = 0; c < SZ; c++) {
      L += cellChar(pb[r][c], true,  false)  + ' ';
      R += cellChar(ab[r][c], false, reveal) + ' ';
    }
    console.log(L + '    ' + R);
  }
  console.log();

  if (pFleet.length) console.log('  Your fleet:  ' + fleetLine(pFleet));
  if (aFleet.length) console.log('  Enemy fleet: ' + fleetLine(aFleet));
  console.log();
  if (msg) { console.log('  ' + msg); console.log(); }
}

// ── Input helpers ─────────────────────────────────────────────────
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.on('close', () => process.exit(0));

const ask   = (p) => new Promise(res => rl.question('  ' + p, a => res(a.trim().toUpperCase())));
const pause = (ms) => new Promise(res => setTimeout(res, ms));

// ── Placement phase ───────────────────────────────────────────────
async function placement() {
  for (const ship of FLEET) {
    while (true) {
      draw();
      console.log($('yellow', `  Place ${ship.name}  (length ${ship.len})`));
      console.log($('dim',    '  Format: column + row + H or V    e.g.  A1H   B3V   J10H'));
      console.log($('dim',    '  Type R to randomly place all remaining ships'));
      console.log();

      const ans = await ask('> ');

      if (ans === 'R') {
        for (const s of FLEET.slice(FLEET.indexOf(ship))) {
          for (let tries = 0; tries < 2000; tries++) {
            const v  = Math.random() < 0.5;
            const sr = Math.floor(Math.random() * SZ);
            const sc = Math.floor(Math.random() * SZ);
            const cells = []; let ok = true;
            for (let i = 0; i < s.len; i++) {
              const rr = v ? sr + i : sr, cc = v ? sc : sc + i;
              if (rr >= SZ || cc >= SZ || pb[rr][cc] !== EMPTY) { ok = false; break; }
              cells.push({ r: rr, c: cc });
            }
            if (ok) {
              cells.forEach(({ r, c }) => pb[r][c] = SHIP);
              pFleet.push({ ...s, cells, hits: 0, sunk: false });
              break;
            }
          }
        }
        msg = $('bgreen', 'All ships placed. Battle begins!');
        return;
      }

      const m = ans.match(/^([A-J])(\d{1,2})([HV])$/);
      if (!m) { msg = $('red', 'Bad format — try A1H, B3V, J10H etc.'); continue; }

      const startC = LETTERS.indexOf(m[1]);
      const startR = parseInt(m[2]) - 1;
      const vert   = m[3] === 'V';

      if (startR < 0 || startR >= SZ) { msg = $('red', 'Row must be 1-10.'); continue; }

      const cells = []; let ok = true;
      for (let i = 0; i < ship.len; i++) {
        const rr = vert ? startR + i : startR;
        const cc = vert ? startC     : startC + i;
        if (rr >= SZ || cc >= SZ || pb[rr][cc] !== EMPTY) { ok = false; break; }
        cells.push({ r: rr, c: cc });
      }
      if (!ok) { msg = $('red', 'Cannot place there — out of bounds or overlapping.'); continue; }

      cells.forEach(({ r, c }) => pb[r][c] = SHIP);
      pFleet.push({ ...ship, cells, hits: 0, sunk: false });
      msg = $('green', `${ship.name} placed.`);
      break;
    }
  }
  msg = $('bgreen', 'All ships placed. Battle begins!');
  draw(); await pause(1000);
}

// ── AI logic (hunt / target) ──────────────────────────────────────
const key       = (r, c) => `${r},${c}`;
const neighbours = (r, c) => {
  const o = [];
  if (r > 0)    o.push({ r: r - 1, c });
  if (r < SZ-1) o.push({ r: r + 1, c });
  if (c > 0)    o.push({ r, c: c - 1 });
  if (c < SZ-1) o.push({ r, c: c + 1 });
  return o;
};

function aiTurn() {
  let r, c;

  while (aiMode === 'target' && aiQ.length > 0) {
    const n = aiQ.shift();
    if (!aiFired.has(key(n.r, n.c))) { r = n.r; c = n.c; break; }
  }

  if (r === undefined) {
    aiMode = 'hunt'; aiQ = [];
    const free = [];
    for (let rr = 0; rr < SZ; rr++)
      for (let cc = 0; cc < SZ; cc++)
        if (!aiFired.has(key(rr, cc))) free.push({ r: rr, c: cc });
    if (!free.length) return '';
    const pick = free[Math.floor(Math.random() * free.length)];
    r = pick.r; c = pick.c;
  }

  aiFired.add(key(r, c)); eShots++;
  const hit = pb[r][c] === SHIP;
  pb[r][c] = hit ? HIT : MISS;
  if (!hit) return $('blue', 'Enemy missed.');

  eHits++;
  const ship = pFleet.find(s => s.cells.some(x => x.r === r && x.c === c));
  if (!ship) return $('red', 'Enemy hit!');

  ship.hits++;
  if (ship.hits >= ship.len) {
    ship.sunk = true;
    ship.cells.forEach(({ r: rr, c: cc }) => pb[rr][cc] = SUNK);
    aiMode = 'hunt'; aiQ = []; aiStack = [];
    return $('bred', `Enemy sank your ${ship.name}!`);
  }

  aiMode = 'target';
  aiStack.push({ r, c });
  const nbs = neighbours(r, c).filter(n => !aiFired.has(key(n.r, n.c)));
  if (aiStack.length >= 2) {
    const prev = aiStack[aiStack.length - 2];
    const rowAxis = prev.r === r;
    aiQ = [
      ...nbs.filter(n => rowAxis ? n.r === r : n.c === c),
      ...nbs.filter(n => rowAxis ? n.r !== r : n.c !== c),
    ];
  } else {
    aiQ = nbs;
  }
  return $('red', `Enemy hit your ${ship.name}!`);
}

// ── Battle phase ──────────────────────────────────────────────────
async function battle() {
  while (true) {
    // Player fires
    while (true) {
      draw();
      console.log($('bgreen', '  YOUR TURN') + $('dim', ' — enter target  e.g. B5  or  J10'));
      console.log();
      const ans = await ask('> ');
      const m = ans.match(/^([A-J])(\d{1,2})$/);
      if (!m) { msg = $('red', 'Invalid — use A1 through J10.'); continue; }
      const cc = LETTERS.indexOf(m[1]);
      const rr = parseInt(m[2]) - 1;
      if (rr < 0 || rr >= SZ) { msg = $('red', 'Row out of range.'); continue; }
      const st = ab[rr][cc];
      if (st === HIT || st === MISS || st === SUNK) { msg = $('red', 'Already fired there.'); continue; }

      pShots++;
      const hit = st === SHIP;
      ab[rr][cc] = hit ? HIT : MISS;
      if (!hit) { msg = $('blue', 'Miss.'); break; }
      pHits++;
      const ship = aFleet.find(s => s.cells.some(x => x.r === rr && x.c === cc));
      if (ship) {
        ship.hits++;
        if (ship.hits >= ship.len) {
          ship.sunk = true;
          ship.cells.forEach(({ r, c }) => ab[r][c] = SUNK);
          msg = $('bgreen', `You sank the enemy ${ship.name}!`);
        } else {
          msg = $('green', 'Hit!');
        }
      }
      break;
    }

    if (aFleet.every(s => s.sunk)) { await endGame(true); return; }

    // AI fires
    draw();
    console.log($('bred', '  ENEMY TURN') + $('dim', ' — incoming fire...'));
    await pause(800 + Math.random() * 600);
    msg = aiTurn();
    if (pFleet.every(s => s.sunk)) { await endGame(false); return; }
  }
}

// ── End game ──────────────────────────────────────────────────────
async function endGame(won) {
  draw(true);
  if (won) {
    console.log($('bgreen', $('bold', '  +============================+')));
    console.log($('bgreen', $('bold', '  |          VICTORY!          |')));
    console.log($('bgreen', $('bold', '  +============================+')));
  } else {
    console.log($('bred', $('bold', '  +============================+')));
    console.log($('bred', $('bold', '  |           DEFEAT           |')));
    console.log($('bred', $('bold', '  +============================+')));
  }
  console.log();
  const pp = pShots ? Math.round(pHits / pShots * 100) : 0;
  const ep = eShots ? Math.round(eHits / eShots * 100) : 0;
  console.log($('white', `  You:   ${pShots} shots  |  ${pHits} hits  |  ${pp}% accuracy`));
  console.log($('dim',   `  Enemy: ${eShots} shots  |  ${eHits} hits  |  ${ep}% accuracy`));
  console.log();
  const again = await ask('Play again? (Y/N): ');
  if (again === 'Y' || again === 'YES') {
    await main();
  } else {
    console.log($('dim', '\n  Fair winds, Admiral.\n'));
    rl.close();
  }
}

// ── Entry point ───────────────────────────────────────────────────
async function main() {
  reset();
  aFleet = fillRandom(ab);
  await placement();
  await battle();
}

main().catch(err => { console.error(err); process.exit(1); });
