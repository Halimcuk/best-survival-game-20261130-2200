// Keyboard and mouse for Embervale: WASD or arrows to move, Shift to sprint, click to
// chop, mine or swing at a wolf, E to eat, 1-5 to build or craft, T for the torch,
// P to pause, M to mute, R to start over.
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';
export const ACTION_RESTART = 'restart';
export const ACTION_CONFIRM = 'confirm';
export const ACTION_EAT = 'eat';
export const ACTION_TORCH = 'torch';

const KEY_BUILD = { Digit1: 'campfire', Digit2: 'wall', Digit3: 'shelter', Digit4: 'torch', Digit5: 'spear' };

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    mx: 0, my: 0, sprint: false,
    attack: false, attackX: 0, attackY: 0,
    build: null, buildX: 0, buildY: 0,
    eat: false, toggleTorch: false,
    actions: [],
  };
  let mouse = { x: 0, y: 0 };

  function updateMove() {
    let mx = 0;
    let my = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    state.mx = mx;
    state.my = my;
    state.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    updateMove();
    if (event.code === 'KeyP' || event.code === 'Escape') state.actions.push(ACTION_PAUSE);
    if (event.code === 'KeyM') state.actions.push(ACTION_MUTE);
    if (event.code === 'KeyR') state.actions.push(ACTION_RESTART);
    if (event.code === 'Enter' || event.code === 'Space') state.actions.push(ACTION_CONFIRM);
    if (event.code === 'KeyE') state.eat = true;
    if (event.code === 'KeyT') state.toggleTorch = true;
    if (KEY_BUILD[event.code]) {
      state.build = KEY_BUILD[event.code];
      state.buildX = mouse.x;
      state.buildY = mouse.y;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    updateMove();
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onMouseDown(event) {
    onMouseMove(event);
    state.attack = true;
    state.attackX = mouse.x;
    state.attackY = mouse.y;
  }

  function onBlur() {
    keys.clear();
    updateMove();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  /** World-space mouse position; the game translates it with the camera. */
  function mouseWorld(camera) {
    return { x: mouse.x + camera.x, y: mouse.y + camera.y };
  }

  function consume() {
    const snapshot = {
      mx: state.mx, my: state.my, sprint: state.sprint,
      attack: state.attack, attackX: state.attackX, attackY: state.attackY,
      build: state.build, buildX: state.buildX, buildY: state.buildY,
      eat: state.eat, toggleTorch: state.toggleTorch,
      actions: state.actions.slice(),
    };
    state.attack = false;
    state.build = null;
    state.eat = false;
    state.toggleTorch = false;
    state.actions.length = 0;
    return snapshot;
  }

  return { state, consume, mouseWorld };
}
