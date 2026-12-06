import { describe, expect, it } from "vitest";
import { formatTime, parseTime } from "../src/shared/time";
import { parseStartParam, parseYouTubeLink } from "../src/shared/youtube";
import { checkItem, itemFromInput, ItemInputSchema, slugify, sortItems, type Item } from "../src/shared/schema";
import { buildClaudePrompt, extractSuggestions } from "../src/shared/prompt";

describe("time", () => {
  it("formats seconds", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(95)).toBe("1:35");
    expect(formatTime(95.5)).toBe("1:35.5");
    expect(formatTime(3723)).toBe("1:02:03");
    expect(formatTime(-4)).toBe("0:00");
  });

  it("parses user input", () => {
    expect(parseTime("95")).toBe(95);
    expect(parseTime("95,5")).toBe(95.5);
    expect(parseTime("1:35")).toBe(95);
    expect(parseTime(" 1:35.5 ")).toBe(95.5);
    expect(parseTime("1:02:03")).toBe(3723);
    expect(parseTime("")).toBeNull();
    expect(parseTime("1:75")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(parseTime("1:2:3:4")).toBeNull();
  });

  it("round-trips", () => {
    for (const s of [0, 5, 59.5, 61, 600, 3599, 3600.5]) expect(parseTime(formatTime(s))).toBe(s);
  });
});

describe("youtube links", () => {
  const id = "M7lc1UVf-VE";
  it.each([
    [id, 0],
    [`https://www.youtube.com/watch?v=${id}`, 0],
    [`https://youtube.com/watch?v=${id}&t=90`, 90],
    [`https://m.youtube.com/watch?feature=share&v=${id}`, 0],
    [`https://youtu.be/${id}?t=1m30s`, 90],
    [`youtu.be/${id}`, 0],
    [`https://www.youtube.com/embed/${id}?start=15`, 15],
    [`https://www.youtube-nocookie.com/embed/${id}`, 0],
    [`https://www.youtube.com/shorts/${id}`, 0],
    [`https://www.youtube.com/live/${id}?si=abc`, 0],
    [`https://music.youtube.com/watch?v=${id}&list=RD`, 0],
    [`www.youtube.com/watch?v=${id}`, 0],
  ])("parses %s", (link, start) => {
    expect(parseYouTubeLink(link)).toEqual({ videoId: id, start });
  });

  it.each(["", "hello", "https://vimeo.com/123", `https://www.youtube.com/watch?v=short`, "https://youtube.com/channel/UC123"])(
    "rejects %s",
    (link) => {
      expect(parseYouTubeLink(link)).toBeNull();
    },
  );

  it("parses start params", () => {
    expect(parseStartParam("1h2m3s")).toBe(3723);
    expect(parseStartParam("45s")).toBe(45);
    expect(parseStartParam(null)).toBe(0);
    expect(parseStartParam("junk")).toBe(0);
  });
});

describe("schema", () => {
  const question = {
    id: "s_1",
    type: "question",
    at: 30,
    kind: "single",
    prompt: "2+2?",
    options: [
      { id: "a", text: "4", correct: true },
      { id: "b", text: "5", correct: false },
    ],
  };

  it("accepts a valid question and fills defaults", () => {
    const result = checkItem(question, 100);
    expect(result.ok).toBe(true);
    if (result.ok && result.item.type === "question") {
      expect(result.item.required).toBe(true);
      expect(result.item.retryFrom).toBeNull();
      expect(result.item.feedbackWrong).toBe("");
    }
  });

  it("requires exactly one correct option for single choice", () => {
    const bad = { ...question, options: question.options.map((o) => ({ ...o, correct: true })) };
    const result = checkItem(bad, null);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain("Tam olarak bir doğru");
  });

  it("allows several correct options for multiple choice", () => {
    const multi = { ...question, kind: "multiple", options: question.options.map((o) => ({ ...o, correct: true })) };
    expect(checkItem(multi, null).ok).toBe(true);
  });

  it("rejects items beyond the video duration and bad retry times", () => {
    expect(checkItem({ ...question, at: 130 }, 100).ok).toBe(false);
    expect(checkItem({ ...question, retryFrom: 50 }, 100).ok).toBe(false);
    expect(checkItem({ ...question, retryFrom: 10 }, 100).ok).toBe(true);
  });

  it("validates popups and bookmarks with Turkish messages", () => {
    const popup = checkItem({ id: "p_1", type: "popup", at: 5, body: "", link: "ftp://x" }, null);
    expect(popup.ok).toBe(false);
    if (!popup.ok) {
      expect(popup.errors.join(" | ")).toContain("Metin: Pop-up metni boş olamaz");
      expect(popup.errors.join(" | ")).toContain("Bağlantı");
    }
    expect(checkItem({ id: "y_1", type: "bookmark", at: 0, title: "Giriş" }, 10).ok).toBe(true);
  });

  it("builds items from Claude input", () => {
    const input = ItemInputSchema.parse({
      type: "question",
      at: 42.34,
      kind: "truefalse",
      prompt: "Güneş bir yıldızdır.",
      options: [
        { text: "Doğru", correct: true },
        { text: "Yanlış", correct: false },
      ],
    });
    const result = checkItem(itemFromInput(input, "s_x"), 100);
    expect(result.ok).toBe(true);
    if (result.ok && result.item.type === "question") {
      expect(result.item.at).toBe(42.3);
      expect(result.item.options.map((o) => o.id)).toEqual(["a", "b"]);
    }
  });

  it("sorts items by time then type", () => {
    const items = [
      { id: "q", type: "question", at: 10 },
      { id: "b", type: "bookmark", at: 10 },
      { id: "p", type: "popup", at: 5 },
    ] as unknown as Item[];
    expect(sortItems(items).map((i) => i.id)).toEqual(["p", "b", "q"]);
  });

  it("slugifies Turkish titles", () => {
    expect(slugify("Fotoğraf Çekimi 101")).toBe("fotograf-cekimi-101");
    expect(slugify("İŞ GÜVENLİĞİ: Giriş")).toBe("is-guvenligi-giris");
    expect(slugify("???")).toBe("proje");
  });
});

describe("prompt", () => {
  const project = {
    schemaVersion: 1 as const,
    id: "deneme",
    title: "Deneme",
    video: { provider: "youtube" as const, videoId: "M7lc1UVf-VE", duration: 300 },
    settings: { preventSkippingRequired: true },
    items: [],
    revision: 0,
    createdAt: "",
    updatedAt: "",
  };

  it("includes the rules, the format and the text", () => {
    const prompt = buildClaudePrompt(project, "Merhaba dünya");
    expect(prompt).toContain("Öneri kuralları");
    expect(prompt).toContain('"oneriler"');
    expect(prompt).toContain("Merhaba dünya");
    expect(prompt).toContain("300 saniye");
  });

  it("extracts suggestions from fenced, bare and array answers", () => {
    const fenced = 'İşte öneriler:\n```json\n{"konum_tahmini": true, "oneriler": [{"type":"bookmark","at":0,"title":"Giriş"}]}\n```';
    expect(extractSuggestions(fenced)).toEqual({ items: [{ type: "bookmark", at: 0, title: "Giriş" }], estimatedPosition: true });
    expect(extractSuggestions('Sonuç: [{"type":"bookmark","at":1,"title":"A"}]').items).toHaveLength(1);
    expect(() => extractSuggestions("JSON yok")).toThrow(/JSON/);
    expect(() => extractSuggestions('{"baska": []}')).toThrow(/oneriler/);
  });
});
