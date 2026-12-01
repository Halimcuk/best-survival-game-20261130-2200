// Embervale — Survive the Long Night: tuning constants for the world, the player,
// the needs that drain, the things you can build, and the wolves that hunt at night.
// All numbers here are the game's own design; nothing is copied from another game.
export const STEP = 1 / 60;
export const BEST_KEY = 'embervale-best-days';
export const WORLD = { width: 1800, height: 1300 };
export const VIEW = { width: 1280, height: 800 };

// One full day: morning light, dusk, a cold night, then dawn. Times are seconds.
export const DAY = { day: 78, dusk: 14, night: 62, dawn: 14 };
export const DAY_LENGTH = DAY.day + DAY.dusk + DAY.night + DAY.dawn;

export const PLAYER = {
  radius: 16,
  speed: 175,
  sprintMultiplier: 1.45,
  gatherRange: 62,
  attackRange: 58,
  spearRange: 86,
};

export const NEEDS = {
  max: 100,
  hungerDrain: 100 / 150, // hunger empties in about 2.5 minutes without food
  energyDrainGather: 3, // per chop / swing
  energyDrainSprint: 9, // per second
  energyRegen: 12, // per second while idle and fed
  warmthDrainNight: 100 / 75, // per second, away from fire at night
  warmthDrainDusk: 100 / 240,
  warmthRegenFire: 26, // per second near a campfire
  warmthRegenDay: 8,
  starveDamage: 3, // health per second at 0 hunger
  freezeDamage: 4, // health per second at 0 warmth
};

export const NODE = {
  treeHits: 3,
  rockHits: 3,
  bushHits: 2,
  mushroomFood: 1,
  respawnSeconds: 45,
};

export const COST = {
  campfire: { wood: 5, stone: 3 },
  wall: { wood: 4, stone: 0 },
  shelter: { wood: 8, stone: 4 },
  torch: { wood: 2, stone: 0 },
  spear: { wood: 3, stone: 2 },
};

export const WOLF = {
  radius: 15,
  speed: 128,
  hp: 5,
  bite: 9,
  biteCooldown: 1.1,
  // Wolves keep their distance from a burning campfire.
  fireKeepOut: 150,
};

export const AXE_DAMAGE = 1;
export const SPEAR_DAMAGE = 2;
export const EAT_HUNGER = 26;
export const MEAT_FOOD = 1; // food a slain wolf leaves behind
