// The marker tray: four call tiles, the chess clock and the drain bar.

const CALL_WORDS = ['PEEK', 'ROTATE', 'SAVE', 'FAKE'];
const INITIALS_WORDS = ['UP', 'NEXT', 'DOWN', 'BACK'];

export class Tray {
  readonly tiles: HTMLButtonElement[];
  private words: HTMLElement[];
  private drain: HTMLElement;
  private hand: SVGGElement;
  private flag: SVGGElement;
  private pressTimers = new Map<number, number>();
  private last = { drain: -1, hand: '', flag: '', late: false };

  constructor(root: Document) {
    this.tiles = [...root.querySelectorAll<HTMLButtonElement>('.tile')];
    this.words = this.tiles.map((t) => t.querySelector<HTMLElement>('[data-word]') as HTMLElement);
    this.drain = root.getElementById('drain') as HTMLElement;
    this.hand = root.getElementById('cc-hand') as unknown as SVGGElement;
    this.flag = root.getElementById('cc-flag') as unknown as SVGGElement;
  }

  useCallWords(): void {
    this.setWords(CALL_WORDS);
  }

  useInitialsWords(): void {
    this.setWords(INITIALS_WORDS);
  }

  private setWords(words: string[]): void {
    this.words.forEach((w, i) => {
      const word = words[i] ?? '';
      if (w.textContent !== word) w.textContent = word;
    });
  }

  /** Brief press-down feedback for a keyboard input. */
  press(i: number): void {
    const tile = this.tiles[i];
    if (!tile) return;
    tile.classList.add('is-pressed');
    const prev = this.pressTimers.get(i);
    if (prev) clearTimeout(prev);
    this.pressTimers.set(
      i,
      window.setTimeout(() => {
        tile.classList.remove('is-pressed');
        this.pressTimers.delete(i);
      }, 120),
    );
  }

  choose(i: number | null): void {
    this.tiles.forEach((t, k) => {
      t.classList.toggle('is-chosen', k === i);
      t.classList.toggle('is-dim', i !== null ? k !== i : true);
    });
  }

  resetTiles(): void {
    for (const t of this.tiles) t.classList.remove('is-chosen', 'is-dim', 'is-pressed');
  }

  /**
   * Chess clock + drain bar. `left` is the share of the decision window remaining (0..1).
   * `flag`: 'rest' (hanging level), 'lift' (being lifted by the hand), 'down' (fell: time out).
   */
  setClock(left: number, flag: 'rest' | 'lift' | 'down', showDrain: boolean): void {
    const d = showDrain ? Math.round(left * 1000) / 1000 : 0;
    if (d !== this.last.drain) {
      this.drain.style.transform = `scaleX(${d})`;
      this.last.drain = d;
    }
    const late = showDrain && left < 0.35;
    if (late !== this.last.late) {
      this.drain.classList.toggle('is-late', late);
      this.last.late = late;
    }
    // The hand sweeps clockwise up to 12 o'clock as the window runs out.
    const hand = `rotate(${(-300 * left).toFixed(1)})`;
    if (hand !== this.last.hand) {
      this.hand.setAttribute('transform', hand);
      this.last.hand = hand;
    }
    // Fallen flag hangs straight down from its pivot at 12 o'clock.
    const deg = flag === 'down' ? 80 : flag === 'lift' ? -22 * (1 - Math.min(1, left / 0.12)) : 0;
    const f = `rotate(${deg.toFixed(1)} 0 -44)`;
    if (f !== this.last.flag) {
      this.flag.setAttribute('transform', f);
      this.last.flag = f;
    }
  }
}
