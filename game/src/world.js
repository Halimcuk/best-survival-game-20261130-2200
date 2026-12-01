// Embervale's world: the forest you gather from, the needs that drain, the things you
// build, and the wolves that hunt after dark. Pure logic, no drawing here: the renderer
// paints whatever this state holds, and the screenshot autopilot drives it with the same
// input a keyboard and mouse produce, so a staged frame is a real game frame.
import { COST, DAY, DAY_LENGTH, EAT_HUNGER, MEAT_FOOD, NEEDS, NODE, PLAYER, SPEAR_DAMAGE, AXE_DAMAGE, WOLF, WORLD } from './config.js';

export const EVENT_OVER = 1;
export const EVENT_WOLF_SLAIN = 2;
export const EVENT_BUILT = 4;
export const EVENT_GATHERED = 8;

export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';
export const KIND_MUSHROOM = 'mushroom';

const CLEARING = { x: WORLD.width / 2, y: WORLD.height / 2, radius: 190 };

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Day phase from seconds into the cycle: day, dusk, night or dawn. */
export function phaseAt(time) {
  const t = time % DAY_LENGTH;
  if (t < DAY.day) return 'day';
  if (t < DAY.day + DAY.dusk) return 'dusk';
  if (t < DAY.day + DAY.dusk + DAY.night) return 'night';
  return 'dawn';
}

/** 0 in full daylight, 1 in the darkest part of the night. */
export function darknessAt(time) {
  const t = time % DAY_LENGTH;
  const dayEnd = DAY.day;
  const duskEnd = DAY.day + DAY.dusk;
  const nightEnd = duskEnd + DAY.night;
  if (t < dayEnd) return 0;
  if (t < duskEnd) return (t - dayEnd) / DAY.dusk;
  if (t < nightEnd) return 1;
  return 1 - (t - nightEnd) / DAY.dawn;
}

function scatter(random, count, kind, minClearing) {
  const out = [];
  let guard = 0;
  while (out.length < count && guard < count * 40) {
    guard += 1;
    const x = random.range(60, WORLD.width - 60);
    const y = random.range(60, WORLD.height - 60);
    if (dist(x, y, CLEARING.x, CLEARING.y) < minClearing) continue;
    if (out.some((n) => dist(n.x, n.y, x, y) < 70)) continue;
    const maxHits = kind === KIND_TREE ? NODE.treeHits : kind === KIND_ROCK ? NODE.rockHits : kind === KIND_BUSH ? NODE.bushHits : 1;
    out.push({ kind, x, y, hits: maxHits, maxHits, size: random.range(0.85, 1.2), sway: random.range(0, Math.PI * 2), respawn: 0 });
  }
  return out;
}

export function createWorld(random) {
  const state = {
    day: 1,
    time: 6, // a few seconds into the first morning
    over: false,
    player: null,
    nodes: [],
    campfires: [],
    walls: [],
    shelters: [],
    torches: [],
    wolves: [],
    particles: [],
    floaters: [],
    log: [],
    stats: { gathered: 0, wolvesSlain: 0, built: 0, eaten: 0 },
    spawnedNight: 0,
    attackCooldown: 0,
    shake: 0,
  };

  function freshPlayer() {
    return {
      x: CLEARING.x, y: CLEARING.y + 40, angle: -Math.PI / 2,
      health: NEEDS.max, hunger: NEEDS.max, energy: NEEDS.max, warmth: NEEDS.max,
      wood: 0, stone: 0, food: 0,
      hasSpear: false, torch: 0, litTorch: false,
      moving: false, sprinting: false, swing: 0,
    };
  }

  function log(message) {
    state.log.unshift(message);
    if (state.log.length > 5) state.log.pop();
  }

  function floater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 1.1 });
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = random.range(0, Math.PI * 2);
      const s = random.range(speed * 0.3, speed);
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 20, life: random.range(0.4, 0.9), maxLife: 0.9, color, size: random.range(2, 4.5) });
    }
  }

  function reset() {
    state.day = 1;
    state.time = 6;
    state.over = false;
    state.player = freshPlayer();
    state.nodes = [
      ...scatter(random, 26, KIND_TREE, 120),
      ...scatter(random, 16, KIND_ROCK, 120),
      ...scatter(random, 14, KIND_BUSH, 90),
      ...scatter(random, 10, KIND_MUSHROOM, 90),
    ];
    state.campfires = [];
    state.walls = [];
    state.shelters = [];
    state.torches = [];
    state.wolves = [];
    state.particles = [];
    state.floaters = [];
    state.log = ['Day 1 — gather wood, stone and berries before dark.'];
    state.stats = { gathered: 0, wolvesSlain: 0, built: 0, eaten: 0 };
    state.spawnedNight = 0;
    state.attackCooldown = 0;
    state.shake = 0;
  }

  function nearestNode(x, y, kinds) {
    let best = null;
    let bestD = Infinity;
    for (const node of state.nodes) {
      if (node.hits <= 0) continue;
      if (kinds && !kinds.includes(node.kind)) continue;
      const d = dist(x, y, node.x, node.y);
      if (d < bestD) { bestD = d; best = node; }
    }
    return best === null ? null : { node: best, d: bestD };
  }

  function nearestWolf(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const wolf of state.wolves) {
      const d = dist(x, y, wolf.x, wolf.y);
      if (d < bestD) { bestD = d; best = wolf; }
    }
    return best === null ? null : { wolf: best, d: bestD };
  }

  function nearFire(x, y) {
    return state.campfires.some((f) => dist(x, y, f.x, f.y) < 190) ||
      state.torches.some((t) => dist(x, y, t.x, t.y) < 120);
  }

  function inShelter(x, y) {
    return state.shelters.some((s) => dist(x, y, s.x, s.y) < 70);
  }

  function canAfford(cost) {
    return state.player.wood >= cost.wood && state.player.stone >= cost.stone;
  }

  function pay(cost) {
    state.player.wood -= cost.wood;
    state.player.stone -= cost.stone;
  }

  function spawnWolves() {
    const count = 1 + state.day;
    for (let i = 0; i < count; i += 1) {
      const edge = random.int(0, 3);
      const x = edge === 0 ? 50 : edge === 1 ? WORLD.width - 50 : random.range(80, WORLD.width - 80);
      const y = edge === 2 ? 50 : edge === 3 ? WORLD.height - 50 : random.range(80, WORLD.height - 80);
      state.wolves.push({ x, y, hp: WOLF.hp, biteCooldown: random.range(0.4, 1), angle: 0, flash: 0, howl: random.range(0, 2) });
    }
    log(`Night ${state.day} — ${count} ${count === 1 ? 'wolf' : 'wolves'} stalk out of the dark!`);
  }

  function gather(node) {
    const p = state.player;
    if (p.energy < NEEDS.energyDrainGather) return false;
    p.energy = Math.max(0, p.energy - NEEDS.energyDrainGather);
    p.swing = 0.28;
    node.hits -= 1;
    if (node.kind === KIND_TREE) {
      p.wood += 1;
      floater(node.x, node.y - 30, '+1 wood', '#c98f4e');
      burst(node.x, node.y - 10, '#8a5a2b', 6, 90);
    } else if (node.kind === KIND_ROCK) {
      p.stone += 1;
      floater(node.x, node.y - 30, '+1 stone', '#b9c0cc');
      burst(node.x, node.y, '#8d97a5', 6, 90);
    } else if (node.kind === KIND_BUSH) {
      p.food += 2;
      floater(node.x, node.y - 26, '+2 berries', '#e26d7a');
      burst(node.x, node.y - 8, '#d94f63', 6, 70);
    } else {
      p.food += NODE.mushroomFood;
      floater(node.x, node.y - 20, '+1 mushroom', '#e8b34b');
      burst(node.x, node.y, '#e8b34b', 5, 60);
    }
    state.stats.gathered += 1;
    if (node.hits <= 0) {
      node.respawn = NODE.respawnSeconds;
      if (node.kind === KIND_TREE) log('A pine falls — the clearing grows quieter.');
    }
    return true;
  }

  function attackAt(tx, ty) {
    const p = state.player;
    if (state.attackCooldown > 0 || p.energy < NEEDS.energyDrainGather) return 0;
    const range = p.hasSpear ? PLAYER.spearRange : PLAYER.attackRange;
    const found = nearestWolf(tx, ty);
    const target = found && found.d < range + 30 ? found.wolf : null;
    p.angle = Math.atan2(ty - p.y, tx - p.x);
    p.swing = 0.28;
    p.energy = Math.max(0, p.energy - NEEDS.energyDrainGather);
    state.attackCooldown = 0.5;
    if (target) {
      target.hp -= p.hasSpear ? SPEAR_DAMAGE : AXE_DAMAGE;
      target.flash = 0.18;
      burst(target.x, target.y, '#ff5a4e', 8, 120);
      state.shake = 0.25;
      if (target.hp <= 0) {
        state.wolves = state.wolves.filter((w) => w !== target);
        state.stats.wolvesSlain += 1;
        p.food += MEAT_FOOD;
        floater(target.x, target.y - 24, `Wolf down! +${MEAT_FOOD} meat`, '#ff9a7a');
        log('A wolf falls. Its meat will keep you fed.');
        return EVENT_WOLF_SLAIN;
      }
      return 0;
    }
    // No wolf in reach: swing at the nearest node instead.
    const near = nearestNode(p.x, p.y, null);
    if (near && near.d < PLAYER.gatherRange + 24) gather(near.node);
    return 0;
  }

  function build(kind, bx, by) {
    const p = state.player;
    const cost = COST[kind];
    if (!cost || !canAfford(cost)) {
      if (cost) log(`Not enough to build — need ${cost.wood} wood${cost.stone ? ` and ${cost.stone} stone` : ''}.`);
      return 0;
    }
    if (dist(p.x, p.y, bx, by) > 130) return 0;
    pay(cost);
    if (kind === 'campfire') {
      state.campfires.push({ x: bx, y: by, flame: 0 });
      log('Campfire lit — its warmth pushes the night back.');
      burst(bx, by, '#ff9a3c', 14, 60);
    } else if (kind === 'wall') {
      state.walls.push({ x: bx, y: by, angle: p.angle });
      log('Wooden wall raised.');
    } else if (kind === 'shelter') {
      state.shelters.push({ x: bx, y: by });
      log('Shelter built — rest here to recover energy and warmth.');
    } else if (kind === 'torch') {
      state.torches.push({ x: bx, y: by });
      p.torch += 1;
      log('Torch planted — a small light in the dark.');
    } else if (kind === 'spear') {
      p.hasSpear = true;
      log('Spear crafted — wolves will think twice.');
    }
    state.stats.built += 1;
    return EVENT_BUILT;
  }

  function eat() {
    const p = state.player;
    if (p.food <= 0) {
      log('Nothing to eat — gather berries or mushrooms first.');
      return;
    }
    if (p.hunger >= NEEDS.max) {
      log('Already full.');
      return;
    }
    p.food -= 1;
    p.hunger = Math.min(NEEDS.max, p.hunger + EAT_HUNGER);
    state.stats.eaten += 1;
    floater(p.x, p.y - 30, `+${EAT_HUNGER} hunger`, '#ffb347');
  }

  function step(dt, input) {
    if (state.over) return 0;
    let events = 0;
    const p = state.player;
    const phase = phaseAt(state.time);

    // Night falls: a new wave stalks in once per night.
    if (phase === 'night' && state.spawnedNight !== state.day) {
      state.spawnedNight = state.day;
      spawnWolves();
    }

    // Movement.
    const sprint = input.sprint && p.energy > 1;
    const speed = PLAYER.speed * (sprint ? PLAYER.sprintMultiplier : 1) * (p.energy <= 0 ? 0.55 : 1);
    const mx = input.mx || 0;
    const my = input.my || 0;
    const len = Math.hypot(mx, my);
    p.moving = len > 0.01;
    p.sprinting = sprint && p.moving;
    if (p.moving) {
      p.x = clamp(p.x + (mx / len) * speed * dt, 24, WORLD.width - 24);
      p.y = clamp(p.y + (my / len) * speed * dt, 24, WORLD.height - 24);
      p.angle = Math.atan2(my, mx);
      if (p.sprinting) p.energy = Math.max(0, p.energy - NEEDS.energyDrainSprint * dt);
    }

    // Walls are solid for the player too.
    for (const wall of state.walls) {
      const d = dist(p.x, p.y, wall.x, wall.y);
      if (d < 26 && d > 0.01) {
        p.x = wall.x + ((p.x - wall.x) / d) * 26;
        p.y = wall.y + ((p.y - wall.y) / d) * 26;
      }
    }

    if (state.attackCooldown > 0) state.attackCooldown -= dt;
    if (p.swing > 0) p.swing -= dt;
    if (state.shake > 0) state.shake -= dt;

    // Actions from input.
    if (input.attack) events |= attackAt(input.attackX ?? p.x + Math.cos(p.angle) * 60, input.attackY ?? p.y + Math.sin(p.angle) * 60);
    if (input.build) events |= build(input.build, input.buildX ?? p.x + Math.cos(p.angle) * 60, input.buildY ?? p.y + Math.sin(p.angle) * 60);
    if (input.eat) eat();
    if (input.toggleTorch) {
      p.litTorch = !p.litTorch;
      log(p.litTorch ? 'Torch lit — the dark shrinks a little.' : 'Torch doused.');
    }

    // Needs drain and recover.
    p.hunger = Math.max(0, p.hunger - NEEDS.hungerDrain * dt);
    if (!p.moving && !p.sprinting) {
      p.energy = Math.min(NEEDS.max, p.energy + NEEDS.energyRegen * dt * (inShelter(p.x, p.y) ? 2.2 : 1));
    }
    const nightCold = phase === 'night' || phase === 'dusk';
    if (nearFire(p.x, p.y)) {
      p.warmth = Math.min(NEEDS.max, p.warmth + NEEDS.warmthRegenFire * dt);
    } else if (inShelter(p.x, p.y)) {
      p.warmth = Math.min(NEEDS.max, p.warmth + NEEDS.warmthRegenFire * 0.5 * dt);
    } else if (phase === 'night') {
      p.warmth = Math.max(0, p.warmth - NEEDS.warmthDrainNight * dt);
    } else if (phase === 'dusk') {
      p.warmth = Math.max(0, p.warmth - NEEDS.warmthDrainDusk * dt);
    } else {
      p.warmth = Math.min(NEEDS.max, p.warmth + NEEDS.warmthRegenDay * dt);
    }
    if (p.hunger <= 0) p.health -= NEEDS.starveDamage * dt;
    if (p.warmth <= 0) p.health -= NEEDS.freezeDamage * dt;
    if (p.health <= 0) {
      p.health = 0;
      state.over = true;
      log(`You did not survive Night ${state.day}.`);
      return events | EVENT_OVER;
    }

    // Wolves hunt.
    for (const wolf of state.wolves) {
      if (wolf.flash > 0) wolf.flash -= dt;
      if (wolf.biteCooldown > 0) wolf.biteCooldown -= dt;
      if (wolf.howl > 0) wolf.howl -= dt;
      const d = dist(wolf.x, wolf.y, p.x, p.y);
      const fire = state.campfires.find((f) => dist(wolf.x, wolf.y, f.x, f.y) < WOLF.fireKeepOut);
      let tx = p.x;
      let ty = p.y;
      if (fire && d > 90) {
        // Circle the firelight, looking for a way in.
        const a = Math.atan2(wolf.y - fire.y, wolf.x - fire.x) + dt * 0.5;
        tx = fire.x + Math.cos(a) * (WOLF.fireKeepOut + 10);
        ty = fire.y + Math.sin(a) * (WOLF.fireKeepOut + 10);
      }
      const wd = dist(wolf.x, wolf.y, tx, ty);
      if (wd > 4) {
        const wSpeed = WOLF.speed * (phase === 'night' ? 1 : 0.85);
        wolf.x += ((tx - wolf.x) / wd) * wSpeed * dt;
        wolf.y += ((ty - wolf.y) / wd) * wSpeed * dt;
        wolf.angle = Math.atan2(ty - wolf.y, tx - wolf.x);
      }
      // Walls block wolves.
      for (const wall of state.walls) {
        const wallD = dist(wolf.x, wolf.y, wall.x, wall.y);
        if (wallD < 28 && wallD > 0.01) {
          wolf.x = wall.x + ((wolf.x - wall.x) / wallD) * 28;
          wolf.y = wall.y + ((wolf.y - wall.y) / wallD) * 28;
        }
      }
      if (d < PLAYER.radius + WOLF.radius + 4 && wolf.biteCooldown <= 0) {
        wolf.biteCooldown = WOLF.biteCooldown;
        p.health = Math.max(0, p.health - WOLF.bite);
        state.shake = 0.3;
        burst(p.x, p.y, '#ff5a4e', 7, 110);
        floater(p.x, p.y - 30, `-${WOLF.bite} health`, '#ff6b5e');
        log('A wolf bites you!');
        if (p.health <= 0) {
          state.over = true;
          log(`You did not survive Night ${state.day}.`);
          return events | EVENT_OVER;
        }
      }
    }

    // Nodes regrow.
    for (const node of state.nodes) {
      if (node.hits <= 0) {
        node.respawn -= dt;
        if (node.respawn <= 0) node.hits = node.maxHits;
      }
    }

    // Campfire flames flicker; particles and floaters age.
    for (const fire of state.campfires) fire.flame += dt;
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const part = state.particles[i];
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      part.vy += 60 * dt;
      part.life -= dt;
      if (part.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.floaters.length - 1; i >= 0; i -= 1) {
      const f = state.floaters[i];
      f.y -= 26 * dt;
      f.life -= dt;
      if (f.life <= 0) state.floaters.splice(i, 1);
    }

    // Dawn: a new day begins.
    state.time += dt;
    if (state.time >= DAY_LENGTH) {
      state.time -= DAY_LENGTH;
      state.day += 1;
      log(`Day ${state.day} dawns — you survived the night.`);
    }
    return events;
  }

  reset();
  return {
    state, reset, step, phaseAt, darknessAt, nearestNode, nearestWolf, nearFire, canAfford, gather,
  };
}
