// The screenshot scenes behind ?shot=gather|shelter|threat|dawn. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a simple
// autopilot (walk to the nearest thing it needs, chop it, build the camp when it can
// afford it, fight the wolves at night, eat when hungry), so the frame is what a real
// game really looks like and the same seed always gives the same frame.
import { DAY, DAY_LENGTH, STEP } from './config.js';
import { EVENT_OVER, phaseAt } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const SAMPLE = STEP;

/** Where the autopilot wants to go and what it wants to do there, each step. */
function autopilot(world) {
  const state = world.state;
  const p = state.player;
  const input = { mx: 0, my: 0, sprint: false, attack: false, attackX: 0, attackY: 0, build: null, buildX: 0, buildY: 0, eat: false, toggleTorch: false };

  function goTo(x, y, arrive) {
    const dx = x - p.x;
    const dy = y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > arrive) {
      input.mx = dx / d;
      input.my = dy / d;
      input.sprint = d > 220 && p.energy > 30;
    }
    return d;
  }

  if (p.hunger < 50 && p.food > 0) input.eat = true;

  // Tired out: stand still and catch your breath before doing anything else.
  if (p.energy < 25) return input;

  // Wolves first: walk up to the nearest one and swing.
  const wolf = world.nearestWolf(p.x, p.y);
  if (wolf && wolf.d < 420) {
    const d = goTo(wolf.wolf.x, wolf.wolf.y, p.hasSpear ? 70 : 46);
    if (d < (p.hasSpear ? 90 : 60)) {
      input.attack = true;
      input.attackX = wolf.wolf.x;
      input.attackY = wolf.wolf.y;
    }
    return input;
  }

  // After dark, hold the campfire: the fight happens in its light, not out in
  // the trees.
  const phase = phaseAt(state.time);
  if ((phase === 'night' || phase === 'dusk') && state.campfires.length > 0) {
    const fire = state.campfires[0];
    goTo(fire.x + 50, fire.y + 30, 40);
    return input;
  }

  // Build the camp when it can be afforded, fire first, then walls, then shelter.
  // The builder walks to the spot first: a build beyond arm's reach does nothing.
  function buildAt(kind, x, y) {
    if (Math.hypot(x - p.x, y - p.y) > 90) {
      goTo(x, y, 60);
      return input;
    }
    input.build = kind;
    input.buildX = x;
    input.buildY = y;
    return input;
  }

  if (state.campfires.length === 0 && p.wood >= 5 && p.stone >= 3) {
    return buildAt('campfire', p.x + 40, p.y + 20);
  }
  if (state.campfires.length > 0 && state.walls.length < 3 && p.wood >= 4) {
    const fire = state.campfires[0];
    const angles = [0.4, 2.4, 4.4];
    const a = angles[state.walls.length];
    return buildAt('wall', fire.x + Math.cos(a) * 90, fire.y + Math.sin(a) * 90);
  }
  if (state.campfires.length > 0 && state.shelters.length === 0 && p.wood >= 8 && p.stone >= 4) {
    const fire = state.campfires[0];
    return buildAt('shelter', fire.x - 110, fire.y + 60);
  }
  if (state.campfires.length > 0 && !p.hasSpear && p.wood >= 3 && p.stone >= 2) {
    input.build = 'spear';
    input.buildX = p.x;
    input.buildY = p.y;
    return input;
  }

  // Stocked up: rest by the fire instead of stripping the whole forest bare.
  if (state.campfires.length > 0 && p.wood >= 20 && p.stone >= 10 && p.food >= 8) {
    const fire = state.campfires[0];
    goTo(fire.x + 60, fire.y + 40, 30);
    return input;
  }

  // Gather what is missing most: enough wood to start, then stone for the fire,
  // then food, then more wood for walls and a shelter.
  let kinds = null;
  if (p.wood < 8) kinds = ['tree'];
  else if (p.stone < 6) kinds = ['rock'];
  else if (p.food < 4) kinds = ['bush', 'mushroom'];
  else kinds = ['tree'];
  const near = world.nearestNode(p.x, p.y, kinds);
  if (near) {
    const d = goTo(near.node.x, near.node.y, 52);
    if (d < 64) {
      input.attack = true;
      input.attackX = near.node.x;
      input.attackY = near.node.y;
    }
  }
  return input;
}

function runFor(world, seconds) {
  for (let i = 0; i < seconds / SAMPLE; i += 1) {
    if (world.step(SAMPLE, autopilot(world)) & EVENT_OVER) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * gather: a bright morning, chopping the first pine. shelter: dusk, the campfire lit
 * with walls and a shelter around it. threat: night, wolves closing in on the firelight.
 * dawn: the morning after the first night, hungry, by a still-burning fire.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'shelter') {
    // Early dusk: the campfire glows against a darkening sky, and the camp is
    // still easy to see.
    runFor(world, DAY.day);
  } else if (name === 'threat') {
    // The world starts 6 s into the morning, so this lands 6 s into the night,
    // with the wolves at the fire's edge and the fight under way.
    runFor(world, DAY.day + DAY.dusk);
  } else if (name === 'dawn') {
    runFor(world, DAY_LENGTH + 10);
  } else {
    // Six seconds in: still chopping the first pines, no camp yet.
    runFor(world, 6);
  }
  const over = world.state.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.day };
}
