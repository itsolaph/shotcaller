import './styles/base.css';
import './styles/game.css';

import { Sound } from './audio';
import { readConfig } from './config';
import { buildCSV, clearDay, loadSettings, saveSettings, subscribe, todayTop } from './store';
import { Game } from './ui/game';
import { localDay } from './engine/prng';

const cfg = readConfig();
const settings = loadSettings();
const sound = new Sound(settings.muted);
const game = new Game(cfg, sound);

// ---- input --------------------------------------------------------------
// Keys 1-4 and the arrows map to the four tiles: up PEEK, right ROTATE, down SAVE, left FAKE.
const KEY_TO_ACTION: Record<string, number> = {
  Digit1: 0, Numpad1: 0, ArrowUp: 0,
  Digit2: 1, Numpad2: 1, ArrowRight: 1,
  Digit3: 2, Numpad3: 2, ArrowDown: 2,
  Digit4: 3, Numpad4: 3, ArrowLeft: 3,
};
// WASD mirrors the arrow layout during attract and freeze (kept free for initials typing on result).
const WASD_TO_ACTION: Record<string, number> = {
  KeyW: 0,
  KeyD: 1,
  KeyS: 2,
  KeyA: 3,
};

const staff = document.getElementById('staff') as HTMLDialogElement;

// Audio starts on the first input that counts as a user activation. For touch that is
// pointerup/click, not pointerdown, so the context is created (or resumed) there.
// Registered before the game's keydown handler so a first key press already has sound.
const unlockAudio = () => sound.unlock();
window.addEventListener('keydown', unlockAudio, { capture: true });
window.addEventListener('pointerup', unlockAudio, { capture: true });
window.addEventListener('click', unlockAudio, { capture: true });

window.addEventListener('keydown', (e) => {
  // Staff panel: Shift+Ctrl+K. Never visible to fans otherwise.
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyK') {
    e.preventDefault();
    openStaff();
    return;
  }
  if (staff.open) return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

  const action = KEY_TO_ACTION[e.code];
  if (action !== undefined) {
    e.preventDefault();
    game.action(action, true);
    return;
  }
  const onButton = e.target instanceof HTMLButtonElement;
  const phase = game.currentPhase;
  if ((phase === 'attract' || phase === 'freeze') && !e.shiftKey) {
    const wasd = WASD_TO_ACTION[e.code];
    if (wasd !== undefined) {
      e.preventDefault();
      game.action(wasd, true);
      return;
    }
  }
  if (phase === 'attract' && !onButton && (e.key === 'Enter' || e.code === 'Space')) {
    e.preventDefault();
    game.action(0, true);
    return;
  }
  if (e.key === 'Enter' && !onButton) {
    e.preventDefault();
    game.confirm();
  } else if (e.key === 'Backspace' && phase === 'result') {
    e.preventDefault();
    game.backspace();
  } else if (e.key === 'Escape') {
    game.skip();
  } else if (/^Key[A-Z]$/.test(e.code) && !e.shiftKey) {
    game.typeLetter(e.code.slice(3));
  }
});

// Tiles: pointerdown for touch/mouse (no click delay), click with detail 0 for keyboard activation.
document.querySelectorAll<HTMLButtonElement>('.tile').forEach((tile) => {
  const action = Number(tile.dataset.action);
  tile.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    game.action(action, false);
  });
  tile.addEventListener('click', (e) => {
    if (e.detail === 0) game.action(action, true);
  });
});

// Any tap on the board starts a run from attract mode ("tap to play").
document.getElementById('surface')?.addEventListener('pointerdown', (e) => {
  if (game.currentPhase !== 'attract') return;
  if ((e.target as Element).closest('button, dialog')) return;
  game.action(0, false);
});

document.querySelectorAll<HTMLButtonElement>('.letter').forEach((b) => {
  b.addEventListener('click', () => game.tapLetter(Number(b.dataset.slot)));
});
document.getElementById('save-initials')?.addEventListener('click', () => game.confirm());
document.getElementById('skip-initials')?.addEventListener('click', () => game.skip());

// ---- staff panel ----------------------------------------------------------

const soundBox = document.getElementById('staff-sound') as HTMLInputElement;
const clearBtn = document.getElementById('staff-clear') as HTMLButtonElement;
const exportBtn = document.getElementById('staff-export') as HTMLButtonElement;
const staffMsg = document.getElementById('staff-msg') as HTMLElement;
const version = document.getElementById('staff-version') as HTMLElement;
version.textContent = `Build ${__BUILD_VERSION__}, ${__BUILD_TIME__}`;
let clearArmed = false;

function openStaff(): void {
  if (staff.open) return;
  soundBox.checked = !sound.isMuted();
  clearArmed = false;
  clearBtn.textContent = "Clear today's board";
  staffMsg.textContent = '';
  game.setPaused(true);
  staff.showModal();
}

staff.addEventListener('close', () => {
  staff.returnValue = '';
  game.setPaused(false);
});

soundBox.addEventListener('change', () => {
  sound.setMuted(!soundBox.checked);
  saveSettings({ muted: !soundBox.checked });
  staffMsg.textContent = soundBox.checked ? 'Sound is on.' : 'Sound is off.';
});

clearBtn.addEventListener('click', () => {
  if (!clearArmed) {
    clearArmed = true;
    clearBtn.textContent = 'Press again to clear';
    staffMsg.textContent = "This removes every entry from today's board.";
    return;
  }
  clearDay();
  game.refreshBestToday();
  clearArmed = false;
  clearBtn.textContent = "Clear today's board";
  staffMsg.textContent = "Today's board is cleared.";
});

exportBtn.addEventListener('click', () => {
  const day = localDay();
  const rows = todayTop(day, 25);
  const url = URL.createObjectURL(new Blob([buildCSV(rows)], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `shotcaller-${day}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  staffMsg.textContent = `Exported ${rows.length} row${rows.length === 1 ? '' : 's'}.`;
});

// Another page (or the staff panel) changed the board: refresh the attract-side best score.
subscribe(() => game.refreshBestToday());

if (cfg.debug) {
  (window as unknown as { __shotcaller: unknown }).__shotcaller = {
    snapshot: () => ({ ...game.snapshot(), audio: sound.state() }),
  };
}

game.start();
