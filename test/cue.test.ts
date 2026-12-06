import { describe, expect, it } from "vitest";
import { CueEngine } from "../src/shared/cue";
import type { Item } from "../src/shared/schema";

const q = (id: string, at: number, required = true): Item => ({
  id,
  type: "question",
  at,
  kind: "single",
  prompt: id,
  options: [
    { id: "a", text: "a", correct: true },
    { id: "b", text: "b", correct: false },
  ],
  feedbackCorrect: "",
  feedbackWrong: "",
  required,
  retryFrom: null,
});

const popup = (id: string, at: number, duration: number, pause = false): Item => ({
  id,
  type: "popup",
  at,
  duration,
  pause,
  title: "",
  body: id,
  link: null,
});

const bookmark = (id: string, at: number): Item => ({ id, type: "bookmark", at, title: id });

/** Oynatmayı 0.2 sn adımlarla ilerletir; ilk eylemi ve zamanını döner. */
function play(engine: CueEngine, from: number, to: number, step = 0.2) {
  for (let t = from; t <= to + 1e-9; t = Math.round((t + step) * 1000) / 1000) {
    const action = engine.update(t);
    if (action) return { action, t };
  }
  return null;
}

describe("CueEngine", () => {
  it("fires a question once when playback reaches it", () => {
    const engine = new CueEngine([q("s1", 10)], { preventSkippingRequired: true });
    const hit = play(engine, 0, 20);
    expect(hit?.action.kind).toBe("question");
    expect(hit?.action.item.id).toBe("s1");
    expect(hit?.t).toBeCloseTo(10, 5);
    engine.markAnswered("s1");
    expect(play(engine, 10.2, 20)).toBeNull();
  });

  it("fires a question placed at 0 on the first tick", () => {
    const engine = new CueEngine([q("s0", 0)], { preventSkippingRequired: true });
    expect(engine.update(0.1)?.item.id).toBe("s0");
  });

  it("snaps back when the question is detected late", () => {
    const engine = new CueEngine([q("s1", 10)], { preventSkippingRequired: true });
    engine.update(9.5);
    const action = engine.update(11.5);
    expect(action).toEqual(expect.objectContaining({ kind: "question", seekTo: 10 }));
  });

  it("brings the learner back to a skipped required question", () => {
    const engine = new CueEngine([q("s1", 10), q("s2", 50)], { preventSkippingRequired: true });
    engine.update(1);
    const action = engine.update(80);
    expect(action).toEqual(expect.objectContaining({ kind: "question", seekTo: 10 }));
    expect(action?.item.id).toBe("s1");
    expect(engine.seekLimit()).toBe(10);
    engine.markAnswered("s1");
    expect(engine.seekLimit()).toBe(50);
  });

  it("lets the learner skip optional questions, and all questions when enforcement is off", () => {
    const optional = new CueEngine([q("s1", 10, false)], { preventSkippingRequired: true });
    optional.update(1);
    expect(optional.update(80)).toBeNull();

    const free = new CueEngine([q("s1", 10)], { preventSkippingRequired: false });
    free.update(1);
    expect(free.update(80)).toBeNull();
    expect(free.seekLimit()).toBe(Infinity);
  });

  it("asks an unanswered question again after rewinding, but not an answered one", () => {
    const engine = new CueEngine([q("s1", 10), q("s2", 20)], { preventSkippingRequired: true });
    expect(play(engine, 0, 12)?.action.item.id).toBe("s1");
    engine.markAnswered("s1");
    expect(play(engine, 10.2, 21)?.action.item.id).toBe("s2");
    // s2 cevaplanmadan başa sarıldı: s1 tekrar sorulmaz, s2 yeniden sorulur
    engine.update(5);
    expect(play(engine, 5.2, 21)?.action.item.id).toBe("s2");
  });

  it("pauses for pause-popups and shows timed popups", () => {
    const engine = new CueEngine([popup("p1", 5, 4), popup("p2", 8, 3, true)], { preventSkippingRequired: true });
    expect(engine.visiblePopups(4).map((p) => p.id)).toEqual([]);
    expect(engine.visiblePopups(6).map((p) => p.id)).toEqual(["p1"]);
    expect(engine.visiblePopups(8.5).map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(engine.visiblePopups(9.5).map((p) => p.id)).toEqual(["p2"]);
    const hit = play(engine, 0, 12);
    expect(hit?.action).toEqual(expect.objectContaining({ kind: "pause-popup" }));
    expect(hit?.action.item.id).toBe("p2");
  });

  it("does not repeat a pause-popup after snapping back to it", () => {
    const engine = new CueEngine([popup("p1", 8, 5, true)], { preventSkippingRequired: true });
    engine.update(7.9);
    expect(engine.update(8.6)).toEqual(expect.objectContaining({ kind: "pause-popup", seekTo: 8 }));
    // oynatıcı 8'e geri alındı ve devam edildi; ölçüm biraz geriden gelebilir
    expect(engine.update(7.98)).toBeNull();
    expect(play(engine, 8.1, 12)).toBeNull();
  });

  it("stops a jump that lands exactly on a required question", () => {
    const engine = new CueEngine([q("s1", 50)], { preventSkippingRequired: true });
    engine.update(10);
    expect(engine.update(50)).toEqual(expect.objectContaining({ kind: "question", seekTo: 50 }));
  });

  it("tracks the active bookmark", () => {
    const engine = new CueEngine([bookmark("b2", 60), bookmark("b1", 0)], { preventSkippingRequired: true });
    expect(engine.activeBookmark(0)?.id).toBe("b1");
    expect(engine.activeBookmark(59)?.id).toBe("b1");
    expect(engine.activeBookmark(61)?.id).toBe("b2");
    expect(engine.bookmarks.map((b) => b.id)).toEqual(["b1", "b2"]);
  });
});
