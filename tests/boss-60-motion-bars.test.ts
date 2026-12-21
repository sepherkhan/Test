import { describe, expect, it } from 'vitest';
import { boss4Schedule } from '../src/game/boss4';
import { GameEngine } from '../src/game/engine';
import { getLevel } from '../src/game/levels';
import { Renderer } from '../src/game/renderer';

const LAYOUT = { width: 1000, height: 1000, bottomOffset: 150 };

type FakeOpts = { reducedMotion?: boolean; calm?: boolean; reduceSetting?: boolean };

function makeFake(opts: FakeOpts) {
  const walls: Array<{ x: number; y: number; w: number; h: number; alpha: number }> = [];
  const marks: Array<{ cx: number; cy: number; alpha: number }> = [];
  const fake: Record<string, unknown> = {
    clock: 0,
    lowFx: false,
    reducedMotion: opts.reducedMotion ?? false,
    calm: opts.calm ?? false,
    reduceSetting: opts.reduceSetting ?? false,
    mirrorGhostCache: new WeakMap(),
    drawWallRect(
      ctx: { globalAlpha: number },
      x: number,
      y: number,
      w: number,
      h: number,
    ) {
      walls.push({ x, y, w, h, alpha: ctx.globalAlpha });
    },
    chevronDown() {},
    drawHazardMarks(
      ctx: { globalAlpha: number },
      cx: number,
      _cy: number,
      _w: number,
      _h: number,
    ) {
      marks.push({ cx, cy: _cy, alpha: ctx.globalAlpha });
    },
  };
  Object.defineProperty(fake, 'motionOff', {
    get(this: FakeOpts) {
      return Boolean(this.reducedMotion || this.calm);
    },
  });
  const mode = Object.getOwnPropertyDescriptor(Renderer.prototype as unknown as object, 'boss60BarMode');
  Object.defineProperty(fake, 'boss60BarMode', {
    get(this: FakeOpts) {
      return mode?.get?.call(this);
    },
  });
  return { fake, walls, marks };
}

function ctxStub() {
  return {
    globalAlpha: 1,
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 0,
    setLineDash() {},
    drawImage() {},
  } as unknown as CanvasRenderingContext2D;
}

function startBoss60(calm = false, reduced = false): GameEngine {
  const engine = new GameEngine({ reducedMotion: reduced });
  engine.setCalm(calm);
  engine.reset(LAYOUT, getLevel(60));
  engine.mercyTime = 0;
  engine.graceTime = 0;
  return engine;
}

function step(engine: GameEngine, frames: number, targetX = 500): void {
  for (let i = 0; i < frames; i++) {
    engine.update(1 / 60, { axis: 0, dragTargetX: targetX, snap: true });
  }
}

function drawWalls(engine: GameEngine, opts: FakeOpts) {
  const { fake, walls } = makeFake(opts);
  (Renderer.prototype as unknown as { drawWalls(ctx: unknown, source: GameEngine): void }).drawWalls.call(
    fake,
    ctxStub(),
    engine,
  );
  return walls;
}

function drawSweepers(engine: GameEngine, opts: FakeOpts) {
  const { fake, marks } = makeFake(opts);
  (
    Renderer.prototype as unknown as { drawBoss4Sweepers(ctx: unknown, source: GameEngine): void }
  ).drawBoss4Sweepers.call(fake, ctxStub(), engine);
  return marks;
}

describe('BOSS 60 ECHO CORE bars respect motion settings', () => {
  it('default keeps the gate bars on the engine hitbox path with full alpha', () => {
    const engine = startBoss60();
    step(engine, 80);
    const wall = engine.mechs.walls[0];
    expect(engine.boss4Info.active).toBe(true);
    expect(wall).toBeTruthy();
    const drawn = drawWalls(engine, {});
    expect(drawn).toHaveLength(2);
    for (const seg of drawn) {
      expect(seg.y).toBeCloseTo(wall.y - wall.h / 2, 6);
      expect(seg.alpha).toBe(1);
    }
  });

  it('Reduce Motion holds the gate bars still just above the player plane', () => {
    const engine = startBoss60();
    step(engine, 80);
    const first = engine.mechs.walls[0];
    const hitY0 = first.y;
    const h = first.h;
    const rm = { reducedMotion: true, reduceSetting: true };
    const a = drawWalls(engine, rm);
    const expectedTop = engine.player.y - 110 - h;
    expect(a[0].y).toBeCloseTo(expectedTop, 6);
    expect(a[0].alpha).toBe(1);

    // The engine hitbox keeps moving at full speed; only the drawn bars hold still.
    step(engine, 12);
    const later = engine.mechs.walls[0];
    expect(later.y).toBeGreaterThan(hitY0 + 150);
    const b = drawWalls(engine, rm);
    expect(b[0].y).toBeCloseTo(expectedTop, 6);
    expect(b[0].y).toBe(a[0].y);
  });

  it('Calm Play draws the gate bars slower and dimmer, and Reduce Motion wins when both are on', () => {
    const engine = startBoss60();
    step(engine, 80);
    const wall = engine.mechs.walls[0];
    const calm = { reducedMotion: true, calm: true, reduceSetting: false };
    const a = drawWalls(engine, calm);
    const pivot = engine.player.y;
    expect(a[0].y).toBeCloseTo(pivot + (wall.y - pivot) * 0.4 - wall.h / 2, 6);
    expect(a[0].alpha).toBe(0.5);

    const beforeY = wall.y;
    step(engine, 12);
    const later = engine.mechs.walls[0];
    const trueDelta = later.y - beforeY;
    expect(trueDelta).toBeGreaterThan(150);
    const b = drawWalls(engine, calm);
    const drawnDelta = b[0].y - a[0].y;
    expect(drawnDelta).toBeGreaterThan(0);
    expect(drawnDelta).toBeCloseTo(trueDelta * 0.4, 4);

    // Reduce Motion + Calm Play: static bars win.
    const both = drawWalls(engine, { reducedMotion: true, calm: true, reduceSetting: true });
    expect(both[0].y).toBeCloseTo(engine.player.y - 110 - later.h, 6);
  });

  it('P3 side sweepers hold still under Reduce Motion and sweep slower and dimmer under Calm Play', () => {
    const engine = startBoss60();
    const schedule = boss4Schedule('phone', 1000, 1000);
    let frames = 0;
    while (engine.mode === 'running' && engine.boss4Sweepers.length === 0 && frames < 3000) {
      const wave = Math.min(44, engine.boss4Info.wavesCleared);
      engine.update(1 / 60, { axis: 0, dragTargetX: schedule.gates[wave].centre, snap: true });
      frames++;
    }
    expect(engine.boss4Sweepers.length).toBeGreaterThan(0);
    const sweeper = engine.boss4Sweepers[0];
    const trueX0 = sweeper.x;

    const normal = drawSweepers(engine, {});
    expect(normal[0].cx).toBeCloseTo(trueX0, 6);
    expect(normal[0].alpha).toBe(1);

    const rm = { reducedMotion: true, reduceSetting: true };
    const staticA = drawSweepers(engine, rm);
    expect(staticA[0].cx).toBeCloseTo((sweeper.minX + sweeper.maxX) / 2, 6);
    expect(staticA[0].alpha).toBe(1);

    const calm = { reducedMotion: true, calm: true, reduceSetting: false };
    const calmA = drawSweepers(engine, calm);
    expect(calmA[0].alpha).toBe(0.5);

    step(engine, 6, sweeper.gapCentre);
    const later = engine.boss4Sweepers[0];
    expect(later).toBeTruthy();
    const trueDelta = Math.abs(later.x - trueX0);
    const staticB = drawSweepers(engine, rm);
    expect(staticB[0].cx).toBe(staticA[0].cx);
    const calmB = drawSweepers(engine, calm);
    const calmDelta = Math.abs(calmB[0].cx - calmA[0].cx);
    expect(calmDelta).toBeCloseTo(trueDelta * 0.4, 3);
  });
});
