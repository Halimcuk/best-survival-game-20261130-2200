// Embervale's renderer: one canvas, painted from the world state. The same draw call
// paints the live game and the staged screenshots, so a screenshot is exactly what a
// player sees. Day and night are painted with a darkness layer that campfires, torches
// and the player cut holes in, so the night really feels dark.
import { COST, DAY, DAY_LENGTH, PLAYER, VIEW, WORLD } from './config.js';
import { darknessAt, phaseAt } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return (((h ^ (h >> 16)) >>> 0) % 1000) / 1000;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, fraction, fill, label, value) {
  ctx.fillStyle = 'rgba(8, 12, 10, 0.62)';
  roundRect(ctx, x - 6, y - 4, w + 12, h + 8, 7);
  ctx.fill();
  ctx.fillStyle = '#20261f';
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = fill;
  if (fraction > 0.005) {
    roundRect(ctx, x, y, Math.max(6, w * fraction), h, 4);
    ctx.fill();
  }
  ctx.fillStyle = '#f5efe0';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${label} ${value}`, x + w + 10, y + h / 2 + 0.5);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = VIEW.width;
  let height = VIEW.height;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth || VIEW.width;
    height = canvas.clientHeight || VIEW.height;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function cameraFor(state) {
    const p = state.player;
    return {
      x: Math.max(0, Math.min(WORLD.width - width, p.x - width / 2)),
      y: Math.max(0, Math.min(WORLD.height - height, p.y - height / 2)),
    };
  }

  function drawGround(cam, darkness, phase) {
    const base = phase === 'night' ? '#1d2b22' : phase === 'dusk' ? '#5a6b3a' : phase === 'dawn' ? '#6d7a44' : '#5d7d3c';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
    // Grass tufts and stones, placed by a hash of the ground grid so the same ground
    // always looks the same.
    const cell = 46;
    const x0 = Math.floor(cam.x / cell);
    const y0 = Math.floor(cam.y / cell);
    for (let gy = y0; gy * cell < cam.y + height + cell; gy += 1) {
      for (let gx = x0; gx * cell < cam.x + width + cell; gx += 1) {
        const h = hash(gx, gy);
        if (h < 0.55) continue;
        const sx = gx * cell + h * 30 - cam.x;
        const sy = gy * cell + ((h * 7919) % 30) - cam.y;
        if (h < 0.8) {
          ctx.strokeStyle = phase === 'night' ? '#2c4433' : '#4c6b31';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - 3, sy - 8);
          ctx.moveTo(sx + 4, sy);
          ctx.lineTo(sx + 6, sy - 7);
          ctx.stroke();
        } else {
          ctx.fillStyle = phase === 'night' ? '#33473a' : '#6b8a48';
          ctx.beginPath();
          ctx.ellipse(sx, sy, 9, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // The clearing at the centre of the world: packed earth where the camp goes.
    const cx = WORLD.width / 2 - cam.x;
    const cy = WORLD.height / 2 - cam.y;
    ctx.fillStyle = phase === 'night' ? '#3a332a' : '#8a7348';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 200, 150, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTree(node, cam) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    const s = node.size;
    const sway = Math.sin(node.sway + node.x * 0.01) * 2;
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(x - 4 * s, y - 6 * s, 8 * s, 16 * s);
    ctx.fillStyle = node.hits <= 0 ? '#5c6650' : '#2e5d2e';
    for (let i = 0; i < 3; i += 1) {
      const w = (34 - i * 9) * s;
      const ty = y - (8 + i * 16) * s;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + sway * (i + 1) * 0.3, ty);
      ctx.lineTo(x + sway * (i + 1) * 0.3, ty - 22 * s);
      ctx.lineTo(x + w / 2 + sway * (i + 1) * 0.3, ty);
      ctx.closePath();
      ctx.fill();
    }
    if (node.hits <= 0) {
      ctx.fillStyle = '#c9b489';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('regrowing…', x, y + 26);
    }
  }

  function drawRock(node, cam) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    const s = node.size;
    ctx.fillStyle = '#7d8894';
    ctx.beginPath();
    ctx.moveTo(x - 20 * s, y + 8 * s);
    ctx.lineTo(x - 12 * s, y - 14 * s);
    ctx.lineTo(x + 8 * s, y - 18 * s);
    ctx.lineTo(x + 20 * s, y + 4 * s);
    ctx.lineTo(x + 10 * s, y + 12 * s);
    ctx.lineTo(x - 10 * s, y + 12 * s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#9aa5b1';
    ctx.beginPath();
    ctx.moveTo(x - 12 * s, y - 14 * s);
    ctx.lineTo(x + 8 * s, y - 18 * s);
    ctx.lineTo(x + 2 * s, y - 4 * s);
    ctx.closePath();
    ctx.fill();
  }

  function drawBush(node, cam) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    const s = node.size;
    ctx.fillStyle = '#3c6b2f';
    ctx.beginPath();
    ctx.arc(x - 10 * s, y, 12 * s, 0, Math.PI * 2);
    ctx.arc(x + 10 * s, y, 12 * s, 0, Math.PI * 2);
    ctx.arc(x, y - 8 * s, 13 * s, 0, Math.PI * 2);
    ctx.fill();
    if (node.hits > 0) {
      ctx.fillStyle = '#e2546a';
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2 + node.sway;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 11 * s, y - 4 * s + Math.sin(a) * 7 * s, 3.2 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawMushroom(node, cam) {
    const x = node.x - cam.x;
    const y = node.y - cam.y;
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(x - 2, y - 8, 4, 10);
    ctx.fillStyle = '#d96a3b';
    ctx.beginPath();
    ctx.arc(x, y - 8, 8, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f5efe0';
    ctx.fillRect(x - 4, y - 11, 2, 2);
    ctx.fillRect(x + 2, y - 13, 2, 2);
  }

  function drawCampfire(fire, cam, time) {
    const x = fire.x - cam.x;
    const y = fire.y - cam.y;
    ctx.fillStyle = '#6f6f74';
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 16, y + Math.sin(a) * 10, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#3a2c1c';
    ctx.fillRect(x - 14, y - 2, 28, 5);
    ctx.fillRect(x - 12, y + 2, 24, 4);
    const flick = Math.sin(time * 9 + fire.x) * 0.5 + Math.sin(time * 23 + fire.y) * 0.5;
    const h = 26 + flick * 5;
    const grad = ctx.createRadialGradient(x, y - 8, 2, x, y - 8, 46);
    grad.addColorStop(0, 'rgba(255, 190, 80, 0.55)');
    grad.addColorStop(1, 'rgba(255, 120, 30, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y - 8, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff7a1e';
    ctx.beginPath();
    ctx.moveTo(x - 10, y);
    ctx.quadraticCurveTo(x - 8, y - h, x, y - h - 6);
    ctx.quadraticCurveTo(x + 8, y - h, x + 10, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath();
    ctx.moveTo(x - 5, y);
    ctx.quadraticCurveTo(x - 4, y - h * 0.55, x, y - h * 0.55 - 3);
    ctx.quadraticCurveTo(x + 4, y - h * 0.55, x + 5, y);
    ctx.closePath();
    ctx.fill();
  }

  function drawWall(wall, cam) {
    const x = wall.x - cam.x;
    const y = wall.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(wall.angle + Math.PI / 2);
    ctx.fillStyle = '#8a6238';
    ctx.fillRect(-20, -7, 40, 14);
    ctx.strokeStyle = '#5f4122';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * 12, -7);
      ctx.lineTo(i * 12, 7);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShelter(shelter, cam) {
    const x = shelter.x - cam.x;
    const y = shelter.y - cam.y;
    ctx.fillStyle = '#7a5a34';
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 16);
    ctx.lineTo(x, y - 26);
    ctx.lineTo(x + 34, y + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4423';
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 16);
    ctx.lineTo(x, y - 8);
    ctx.lineTo(x + 12, y + 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3f2d16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 26);
    ctx.lineTo(x, y + 16);
    ctx.stroke();
  }

  function drawTorch(t, cam, time) {
    const x = t.x - cam.x;
    const y = t.y - cam.y;
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(x - 2, y - 6, 4, 16);
    const flick = Math.sin(time * 11 + t.x) * 2;
    ctx.fillStyle = '#ffb13c';
    ctx.beginPath();
    ctx.arc(x, y - 10 + flick * 0.3, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWolf(wolf, cam, time) {
    const x = wolf.x - cam.x;
    const y = wolf.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(wolf.angle);
    ctx.fillStyle = wolf.flash > 0 ? '#c94f43' : '#5d6b73';
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(20, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(15, -7);
    ctx.lineTo(18, -15);
    ctx.lineTo(22, -7);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(15, 7);
    ctx.lineTo(18, 15);
    ctx.lineTo(22, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#46545c';
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(-30, -6 + Math.sin(time * 6 + wolf.x) * 2);
    ctx.lineTo(-30, 6 + Math.sin(time * 6 + wolf.x) * 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffcf3c';
    ctx.beginPath();
    ctx.arc(23, -3, 1.8, 0, Math.PI * 2);
    ctx.arc(23, 3, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer(p, cam, time) {
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    const bob = p.moving ? Math.sin(time * 12) * 2 : 0;
    ctx.save();
    ctx.translate(x, y + bob * 0.4);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3e6b4f';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(-13, 12);
    ctx.lineTo(13, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(0, -14, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2e5238';
    ctx.beginPath();
    ctx.arc(0, -16, 9, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    // The tool in hand: axe, or the crafted spear.
    const arm = p.angle;
    const hx = Math.cos(arm) * 14;
    const hy = Math.sin(arm) * 14;
    ctx.strokeStyle = p.hasSpear ? '#8a6b3d' : '#7a5230';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    const reach = p.hasSpear ? 26 : 16;
    const swing = p.swing > 0 ? Math.sin((0.28 - p.swing) / 0.28 * Math.PI) * 0.9 : 0;
    const a2 = arm + swing;
    ctx.lineTo(hx + Math.cos(a2) * reach, hy + Math.sin(a2) * reach);
    ctx.stroke();
    if (!p.hasSpear) {
      ctx.fillStyle = '#b9c0cc';
      ctx.beginPath();
      ctx.arc(hx + Math.cos(a2) * (reach + 3), hy + Math.sin(a2) * (reach + 3), 5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#c8ccd4';
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(a2) * (reach + 8), hy + Math.sin(a2) * (reach + 8));
      ctx.lineTo(hx + Math.cos(a2) * reach - Math.sin(a2) * 4, hy + Math.sin(a2) * reach + Math.cos(a2) * 4);
      ctx.lineTo(hx + Math.cos(a2) * reach + Math.sin(a2) * 4, hy + Math.sin(a2) * reach - Math.cos(a2) * 4);
      ctx.closePath();
      ctx.fill();
    }
    if (p.litTorch) {
      const tx = -Math.cos(arm) * 14;
      const ty = -Math.sin(arm) * 14;
      ctx.fillStyle = '#ffb13c';
      ctx.beginPath();
      ctx.arc(tx, ty - 6, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // The night is a dark layer painted over the world, with holes cut where the
  // firelight reaches. The layer is built on an offscreen canvas first: cutting
  // holes straight into the main canvas would erase the world underneath too.
  let darkLayer = null;
  function drawDarkness(state, cam, darkness) {
    if (darkness <= 0.01) return;
    if (!darkLayer || darkLayer.width !== Math.floor(width) || darkLayer.height !== Math.floor(height)) {
      darkLayer = document.createElement('canvas');
      darkLayer.width = Math.floor(width);
      darkLayer.height = Math.floor(height);
    }
    const dctx = darkLayer.getContext('2d');
    dctx.clearRect(0, 0, width, height);
    dctx.globalCompositeOperation = 'source-over';
    dctx.fillStyle = `rgba(6, 10, 26, ${darkness * 0.84})`;
    dctx.fillRect(0, 0, width, height);
    dctx.globalCompositeOperation = 'destination-out';
    function hole(x, y, r, alpha) {
      const g = dctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = g;
      dctx.beginPath();
      dctx.arc(x, y, r, 0, Math.PI * 2);
      dctx.fill();
    }
    const p = state.player;
    hole(p.x - cam.x, p.y - cam.y, p.litTorch ? 220 : 150, 0.95);
    for (const fire of state.campfires) hole(fire.x - cam.x, fire.y - cam.y, 260, 0.98);
    for (const t of state.torches) hole(t.x - cam.x, t.y - cam.y, 150, 0.9);
    ctx.drawImage(darkLayer, 0, 0);
  }

  function drawHud(state, screen) {
    const p = state.player;
    const phase = phaseAt(state.time);
    ctx.textBaseline = 'alphabetic';
    // Needs, top left.
    bar(ctx, 16, 18, 150, 13, p.health / 100, '#e2544a', 'Health', Math.ceil(p.health));
    bar(ctx, 16, 44, 150, 13, p.hunger / 100, '#f08a2e', 'Hunger', Math.ceil(p.hunger));
    bar(ctx, 16, 70, 150, 13, p.energy / 100, '#58b368', 'Energy', Math.ceil(p.energy));
    bar(ctx, 16, 96, 150, 13, p.warmth / 100, '#4aa3df', 'Warmth', Math.ceil(p.warmth));
    // Day and time, top centre.
    const dayLabel = `Day ${state.day} — ${phase[0].toUpperCase()}${phase.slice(1)}`;
    ctx.fillStyle = 'rgba(8, 12, 10, 0.62)';
    roundRect(ctx, width / 2 - 130, 12, 260, 34, 9);
    ctx.fill();
    const t = (state.time % DAY_LENGTH) / DAY_LENGTH;
    const cx = width / 2;
    const cy = 29;
    ctx.strokeStyle = '#f5efe0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 11, Math.PI, 0);
    ctx.stroke();
    const orbA = Math.PI + t * Math.PI;
    const ox = cx + Math.cos(orbA) * 11;
    const oy = cy + Math.sin(orbA) * 11;
    ctx.fillStyle = phase === 'night' ? '#e8e4d0' : '#ffd23c';
    ctx.beginPath();
    ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5efe0';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(dayLabel, width / 2 + 24, 33);
    // Resources, top right.
    const res = [
      `Wood ${p.wood}`, `Stone ${p.stone}`, `Food ${p.food}`,
      p.hasSpear ? 'Spear ✓' : 'Spear —', `Torch x${p.torch}${p.litTorch ? ' (lit)' : ''}`,
    ];
    ctx.fillStyle = 'rgba(8, 12, 10, 0.62)';
    roundRect(ctx, width - 176, 12, 160, 22 + res.length * 18, 9);
    ctx.fill();
    ctx.fillStyle = '#f5efe0';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    res.forEach((line, i) => ctx.fillText(line, width - 164, 34 + i * 18));
    // Build bar, bottom centre.
    const builds = [
      ['1', 'Campfire', COST.campfire], ['2', 'Wall', COST.wall], ['3', 'Shelter', COST.shelter],
      ['4', 'Torch', COST.torch], ['5', 'Spear', COST.spear],
    ];
    const bw = 118;
    const bx0 = width / 2 - (builds.length * (bw + 8)) / 2;
    builds.forEach(([key, name, cost], i) => {
      const x = bx0 + i * (bw + 8);
      const afford = p.wood >= cost.wood && p.stone >= cost.stone;
      ctx.fillStyle = afford ? 'rgba(20, 30, 22, 0.78)' : 'rgba(20, 30, 22, 0.45)';
      roundRect(ctx, x, height - 52, bw, 40, 8);
      ctx.fill();
      ctx.fillStyle = afford ? '#f5efe0' : '#9a9a8e';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`[${key}] ${name}`, x + bw / 2, height - 36);
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(`${cost.wood} wood${cost.stone ? ` + ${cost.stone} stone` : ''}`, x + bw / 2, height - 20);
    });
    ctx.fillStyle = '#f5efe0';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WASD move · Shift sprint · Click chop / fight · E eat · T torch · P pause', width / 2, height - 60);
    // Message log, bottom left.
    ctx.textAlign = 'left';
    state.log.forEach((line, i) => {
      ctx.fillStyle = `rgba(8, 12, 10, ${0.62 - i * 0.1})`;
      ctx.font = '12px system-ui, sans-serif';
      const w = ctx.measureText(line).width + 16;
      roundRect(ctx, 12, height - 108 + i * 20, w, 17, 6);
      ctx.fill();
      ctx.fillStyle = '#f5efe0';
      ctx.fillText(line, 20, height - 96 + i * 20);
    });
    // Night warning banner.
    if (phase === 'night' && state.wolves.length > 0) {
      ctx.fillStyle = 'rgba(120, 20, 16, 0.8)';
      roundRect(ctx, width / 2 - 150, 56, 300, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#ffd9d0';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${state.wolves.length} ${state.wolves.length === 1 ? 'wolf' : 'wolves'} hunting — stay near the fire!`, width / 2, 74);
    }
    if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(6, 10, 8, 0.66)';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#f5efe0';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Paused', width / 2, height / 2 - 10);
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillText('Press P to keep surviving.', width / 2, height / 2 + 20);
    }
  }

  function drawTitle(state, best) {
    const phase = 'day';
    drawGround({ x: 0, y: 0 }, 0, phase);
    ctx.fillStyle = 'rgba(6, 12, 8, 0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23c';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText('EMBERVALE', width / 2, height / 2 - 110);
    ctx.fillStyle = '#f5efe0';
    ctx.font = '22px Georgia, serif';
    ctx.fillText('Survive the Long Night', width / 2, height / 2 - 72);
    ctx.font = '15px system-ui, sans-serif';
    const lines = [
      'Gather wood, stone and berries while the sun is up.',
      'Build a campfire, walls and a shelter before dark.',
      'Wolves hunt at night — and the cold bites harder than they do.',
      '',
      'WASD move · Shift sprint · Click to chop, mine and fight · E eat',
      '1 Campfire · 2 Wall · 3 Shelter · 4 Torch · 5 Spear · T torch · P pause',
    ];
    lines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 30 + i * 24));
    if (best > 0) {
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(`Best run: survived ${best} ${best === 1 ? 'day' : 'days'}`, width / 2, height / 2 + 132);
    }
    ctx.fillStyle = '#f5efe0';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('Click or press Enter to begin', width / 2, height / 2 + 168);
  }

  function drawOver(state, best) {
    drawHud(state, SCREEN_OVER);
    ctx.fillStyle = 'rgba(6, 8, 10, 0.6)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff6b5e';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText('The night took you.', width / 2, height / 2 - 70);
    ctx.fillStyle = '#f5efe0';
    ctx.font = '17px system-ui, sans-serif';
    const s = state.stats;
    ctx.fillText(`You survived ${state.day} ${state.day === 1 ? 'day' : 'days'} · ${s.wolvesSlain} ${s.wolvesSlain === 1 ? 'wolf' : 'wolves'} slain · ${s.gathered} resources gathered · ${s.built} things built`, width / 2, height / 2 - 30);
    if (state.day > best) {
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('A new best run!', width / 2, height / 2 + 2);
    }
    ctx.fillStyle = '#f5efe0';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Press R to try again', width / 2, height / 2 + 36);
  }

  function draw(state, screen, best) {
    resize();
    const p = state.player;
    const cam = cameraFor(state);
    const phase = phaseAt(state.time);
    const darkness = darknessAt(state.time);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return { camera: cam };
    }
    const shake = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 22 : 0;
    ctx.save();
    ctx.translate(shake, shake * 0.6);
    drawGround(cam, darkness, phase);
    const drawables = [];
    for (const node of state.nodes) drawables.push({ y: node.y, draw: () => {
      if (node.kind === 'tree') drawTree(node, cam);
      else if (node.kind === 'rock') drawRock(node, cam);
      else if (node.kind === 'bush') drawBush(node, cam);
      else drawMushroom(node, cam);
    } });
    for (const shelter of state.shelters) drawables.push({ y: shelter.y, draw: () => drawShelter(shelter, cam) });
    for (const wall of state.walls) drawables.push({ y: wall.y, draw: () => drawWall(wall, cam) });
    for (const fire of state.campfires) drawables.push({ y: fire.y, draw: () => drawCampfire(fire, cam, state.time) });
    for (const t of state.torches) drawables.push({ y: t.y, draw: () => drawTorch(t, cam, state.time) });
    for (const wolf of state.wolves) drawables.push({ y: wolf.y, draw: () => drawWolf(wolf, cam, state.time) });
    drawables.push({ y: p.y, draw: () => drawPlayer(p, cam, state.time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();
    // Particles and floating pick-up text.
    for (const part of state.particles) {
      ctx.globalAlpha = Math.max(0, part.life / part.maxLife);
      ctx.fillStyle = part.color;
      ctx.fillRect(part.x - cam.x - part.size / 2, part.y - cam.y - part.size / 2, part.size, part.size);
    }
    ctx.globalAlpha = 1;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const f of state.floaters) {
      ctx.globalAlpha = Math.max(0, f.life / 1.1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x - cam.x, f.y - cam.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    drawDarkness(state, cam, darkness);
    drawHud(state, screen);
    if (screen === SCREEN_OVER) drawOver(state, best);
    return { camera: cam };
  }

  return { draw, cameraFor, resize };
}
