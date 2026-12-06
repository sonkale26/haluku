import { sortItems } from "./items";
import type { Bookmark, Item, Popup, Question } from "./schema";

/** İki okuma arasındaki ileri sıçrama bu değerden küçükse normal oynatma sayılır (hız 2x ve yavaş yoklama dahil). */
export const NATURAL_STEP = 3;
/** Bu kadar geri gidiş "geri sarma" sayılır. */
const BACKWARD_STEP = 0.3;
/** Soru, zamanından bu kadar geç yakalanırsa oynatıcı sorunun tam zamanına geri alınır. */
const SNAP_TOLERANCE = 0.3;

export type CueAction =
  | { kind: "question"; item: Question; seekTo: number | null }
  | { kind: "pause-popup"; item: Popup; seekTo: number | null };

export interface CueOptions {
  preventSkippingRequired: boolean;
}

/**
 * Video zamanını izleyip hangi etkileşimin ne zaman açılacağına karar verir.
 * Tarayıcıdan bağımsızdır; oynatıcı her okumada update(t) çağırır.
 */
export class CueEngine {
  private readonly items: Item[];
  private readonly answered = new Set<string>();
  private readonly fired = new Set<string>();
  private last = -0.001;

  constructor(items: Item[], private readonly options: CueOptions) {
    this.items = sortItems(items);
  }

  get questions(): Question[] {
    return this.items.filter((i): i is Question => i.type === "question");
  }

  get bookmarks(): Bookmark[] {
    return this.items.filter((i): i is Bookmark => i.type === "bookmark");
  }

  isAnswered(id: string): boolean {
    return this.answered.has(id);
  }

  markAnswered(id: string): void {
    this.answered.add(id);
  }

  /** Soruyu yeniden sorulabilir yapar (ör. "ilgili kısmı tekrar izle" seçildiğinde). */
  rearm(id: string): void {
    this.fired.delete(id);
  }

  /** Oynatıcıdan gelen her zaman okumasında çağrılır; yapılması gereken eylemi döner. */
  update(t: number): CueAction | null {
    const prev = this.last;
    this.last = t;
    const delta = t - prev;

    if (delta < -BACKWARD_STEP) {
      for (const id of [...this.fired]) {
        const item = this.items.find((i) => i.id === id);
        if (item && item.at > t) this.fired.delete(id);
      }
      return null;
    }
    if (delta <= 0) return null;

    const crossed = (item: Item) => item.at > prev && item.at <= t + 0.05;
    // Oynatıcı öğenin tam zamanına geri alınacaksa, sonraki okumanın geri sarma sanılmaması için son zamanı da taşı.
    const snap = (item: Item) => {
      if (t - item.at <= SNAP_TOLERANCE) return null;
      this.last = item.at;
      return item.at;
    };

    if (delta > NATURAL_STEP) {
      if (!this.options.preventSkippingRequired) return null;
      const skipped = this.questions.find((q) => q.required && !this.answered.has(q.id) && crossed(q));
      if (!skipped) return null;
      this.fired.add(skipped.id);
      this.last = skipped.at;
      return { kind: "question", item: skipped, seekTo: skipped.at };
    }

    for (const item of this.items) {
      if (!crossed(item) || this.fired.has(item.id)) continue;
      if (item.type === "question" && !this.answered.has(item.id)) {
        this.fired.add(item.id);
        return { kind: "question", item, seekTo: snap(item) };
      }
      if (item.type === "popup" && item.pause) {
        this.fired.add(item.id);
        return { kind: "pause-popup", item, seekTo: snap(item) };
      }
    }
    return null;
  }

  /** Zamanı gelmiş ve süresi dolmamış pop-up'lar. */
  visiblePopups(t: number): Popup[] {
    return this.items.filter((i): i is Popup => i.type === "popup" && i.at <= t + 0.05 && t < i.at + i.duration);
  }

  activeBookmark(t: number): Bookmark | null {
    let active: Bookmark | null = null;
    for (const b of this.bookmarks) if (b.at <= t + 0.05) active = b;
    return active;
  }

  /** İleri sarmaya izin verilen en son nokta: cevaplanmamış ilk zorunlu sorunun zamanı. */
  seekLimit(): number {
    if (!this.options.preventSkippingRequired) return Infinity;
    const next = this.questions.find((q) => q.required && !this.answered.has(q.id));
    return next ? next.at : Infinity;
  }
}
