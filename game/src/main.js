// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the forest and the wolves. ?shot=gather|shelter|threat|dawn (with
// &seed=N) stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
//
// Sound is synthesised with WebAudio (a chop thock, a coin-like pickup blip, a wolf
// growl, a fire crackle): no sound files, nothing to download.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_OVER } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

let muted = false;
let audio = null;
function ensureAudio() {
  if (!audio) {
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      audio = null;
    }
  }
  if (audio && audio.state === 'suspended') audio.resume();
  return audio;
}
function blip(freq, dur, type, gain) {
  if (muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(gain || 0.08, ctx.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur);
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best run then lasts this visit only.
  }
}

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let wasGathered = 0;
  let wasSlain = 0;

  function startPlay() {
    world.reset();
    screen = SCREEN_PLAY;
    wasGathered = 0;
    wasSlain = 0;
    announce('Day 1. Gather wood, stone and berries before dark.');
  }

  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const snap = input.consume();
    for (const action of snap.actions) {
      if (action === ACTION_CONFIRM && screen === SCREEN_TITLE) {
        ensureAudio();
        startPlay();
      } else if (action === ACTION_PAUSE && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
        screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
      } else if (action === ACTION_MUTE) {
        muted = !muted;
        announce(muted ? 'Sound off.' : 'Sound on.');
      } else if (action === ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
        startPlay();
      }
    }
    if (screen === SCREEN_PLAY) {
      // Mouse clicks arrive in screen pixels; the world wants world pixels.
      const { camera } = renderer.draw(world.state, screen, best);
      snap.attackX += camera.x;
      snap.attackY += camera.y;
      snap.buildX += camera.x;
      snap.buildY += camera.y;
      accumulator += elapsed;
      let events = 0;
      while (accumulator >= STEP) {
        accumulator -= STEP;
        events |= world.step(STEP, snap);
        snap.attack = false;
        snap.build = null;
        snap.eat = false;
        snap.toggleTorch = false;
      }
      const st = world.state.stats;
      if (st.gathered > wasGathered) { blip(660, 0.08, 'triangle', 0.06); wasGathered = st.gathered; }
      if (st.wolvesSlain > wasSlain) { blip(140, 0.3, 'sawtooth', 0.09); wasSlain = st.wolvesSlain; }
      if (events & EVENT_OVER) {
        screen = SCREEN_OVER;
        blip(90, 0.8, 'sawtooth', 0.1);
        if (world.state.day > best) {
          best = world.state.day;
          saveBest(best);
        }
        announce(`The night took you on day ${world.state.day}. Press R to try again.`);
      }
    }
    renderer.draw(world.state, screen, best);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
