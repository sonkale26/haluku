import { z } from "zod";
import { formatTime } from "./time";
export { KIND_LABELS, sortItems, summarizeItem, TYPE_LABELS } from "./items";

export const SCHEMA_VERSION = 1 as const;
export const MAX_SECONDS = 24 * 3600;

const seconds = () =>
  z.number().finite().min(0, "Zaman negatif olamaz").max(MAX_SECONDS, "Zaman çok büyük");

export const IdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "Geçersiz kimlik");
export const SlugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/, "Geçersiz proje kimliği");
export const VideoIdSchema = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "Geçersiz YouTube video kimliği");

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export const BookmarkSchema = z.object({
  id: IdSchema,
  type: z.literal("bookmark"),
  at: seconds(),
  title: z.string().trim().min(1, "Yer imi başlığı boş olamaz").max(120, "Başlık en fazla 120 karakter olabilir"),
});

export const OptionSchema = z.object({
  id: IdSchema,
  text: z.string().trim().min(1, "Seçenek metni boş olamaz").max(300, "Seçenek en fazla 300 karakter olabilir"),
  correct: z.boolean(),
});

export const QUESTION_KINDS = ["single", "multiple", "truefalse"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const QuestionSchema = z.object({
  id: IdSchema,
  type: z.literal("question"),
  at: seconds(),
  kind: z.enum(QUESTION_KINDS),
  prompt: z.string().trim().min(1, "Soru metni boş olamaz").max(1000, "Soru en fazla 1000 karakter olabilir"),
  options: z
    .array(OptionSchema)
    .min(2, "En az iki seçenek gerekli")
    .max(8, "En fazla sekiz seçenek olabilir"),
  feedbackCorrect: z.string().trim().max(1000).default(""),
  feedbackWrong: z.string().trim().max(1000).default(""),
  required: z.boolean().default(true),
  retryFrom: seconds().nullable().default(null),
});

export const PopupSchema = z.object({
  id: IdSchema,
  type: z.literal("popup"),
  at: seconds(),
  duration: z.number().finite().min(1, "Süre en az 1 saniye olmalı").max(600, "Süre en fazla 600 saniye olabilir").default(8),
  pause: z.boolean().default(false),
  title: z.string().trim().max(120, "Başlık en fazla 120 karakter olabilir").default(""),
  body: z.string().trim().min(1, "Pop-up metni boş olamaz").max(2000, "Metin en fazla 2000 karakter olabilir"),
  link: z
    .string()
    .trim()
    .max(500)
    .refine(isHttpUrl, "Bağlantı http:// ya da https:// ile başlamalı")
    .nullable()
    .default(null),
});

export const ItemSchema = z
  .discriminatedUnion("type", [BookmarkSchema, QuestionSchema, PopupSchema])
  .superRefine((item, ctx) => {
    if (item.type !== "question") return;
    const ids = new Set(item.options.map((o) => o.id));
    if (ids.size !== item.options.length) {
      ctx.addIssue({ code: "custom", message: "Seçenek kimlikleri benzersiz olmalı", path: ["options"] });
    }
    const correct = item.options.filter((o) => o.correct).length;
    if (item.kind === "multiple") {
      if (correct < 1) ctx.addIssue({ code: "custom", message: "En az bir doğru seçenek işaretlenmeli", path: ["options"] });
    } else if (correct !== 1) {
      ctx.addIssue({ code: "custom", message: "Tam olarak bir doğru seçenek işaretlenmeli", path: ["options"] });
    }
    if (item.kind === "truefalse" && item.options.length !== 2) {
      ctx.addIssue({ code: "custom", message: "Doğru/Yanlış sorusunda iki seçenek olmalı", path: ["options"] });
    }
  });

export type Bookmark = z.infer<typeof BookmarkSchema>;
export type Question = z.infer<typeof QuestionSchema>;
export type Popup = z.infer<typeof PopupSchema>;
export type Option = z.infer<typeof OptionSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type ItemType = Item["type"];

export const ProjectSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: SlugSchema,
    title: z.string().trim().min(1, "Proje adı boş olamaz").max(200),
    video: z.object({
      provider: z.literal("youtube"),
      videoId: VideoIdSchema,
      duration: z.number().finite().positive().nullable().default(null),
    }),
    settings: z
      .object({ preventSkippingRequired: z.boolean().default(true) })
      .default({ preventSkippingRequired: true }),
    items: z.array(ItemSchema).default([]),
    revision: z.number().int().min(0).default(0),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .superRefine((project, ctx) => {
    const seen = new Set<string>();
    project.items.forEach((item, index) => {
      if (seen.has(item.id)) {
        ctx.addIssue({ code: "custom", message: `Aynı kimlik iki kez kullanılmış: ${item.id}`, path: ["items", index, "id"] });
      }
      seen.add(item.id);
    });
  });

export type Project = z.infer<typeof ProjectSchema>;

export const SUGGESTION_SOURCES = ["claude", "ice-aktarma"] as const;

export const SuggestionSchema = z.object({
  item: ItemSchema,
  source: z.enum(SUGGESTION_SOURCES),
  estimatedPosition: z.boolean().default(false),
  note: z.string().max(500).default(""),
  createdAt: z.string(),
});

export type Suggestion = z.infer<typeof SuggestionSchema>;

export const SuggestionsFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  suggestions: z.array(SuggestionSchema).default([]),
});

// ---- Claude'un (ya da kopyala-yapıştırın) gönderdiği, kimliksiz öneri biçimi ----

const OptionInputSchema = z.object({
  text: z.string().describe("Seçenek metni"),
  correct: z.boolean().describe("Doğru seçenekse true"),
});

export const BookmarkInputSchema = z.object({
  type: z.literal("bookmark"),
  at: z.number().describe("Bölümün başladığı saniye"),
  title: z.string().describe("Kısa bölüm başlığı"),
});

export const QuestionInputSchema = z.object({
  type: z.literal("question"),
  at: z.number().describe("Sorunun çıkacağı saniye: ilgili konu anlatıldıktan hemen sonrası"),
  kind: z
    .enum(QUESTION_KINDS)
    .describe("single: tek doğru cevap, multiple: birden çok doğru cevap, truefalse: doğru/yanlış"),
  prompt: z.string().describe("Soru metni"),
  options: z
    .array(OptionInputSchema)
    .describe("Seçenekler. truefalse için tam iki seçenek: 'Doğru' ve 'Yanlış'"),
  feedbackCorrect: z.string().optional().describe("Doğru cevapta gösterilecek kısa açıklama"),
  feedbackWrong: z.string().optional().describe("Yanlış cevapta gösterilecek, doğruyu açıklayan kısa metin"),
  required: z.boolean().optional().describe("Cevaplanmadan ileri sarılamasın mı (varsayılan true)"),
  retryFrom: z
    .number()
    .nullable()
    .optional()
    .describe("Yanlış cevapta tekrar izletilecek bölümün başladığı saniye"),
});

export const PopupInputSchema = z.object({
  type: z.literal("popup"),
  at: z.number().describe("Kartın çıkacağı saniye"),
  duration: z.number().optional().describe("Ekranda kalma süresi, saniye (varsayılan 8)"),
  pause: z.boolean().optional().describe("Kart çıkınca video dursun mu (varsayılan false)"),
  title: z.string().optional().describe("Kısa başlık"),
  body: z.string().describe("Bir iki cümlelik bilgi metni"),
  link: z.string().nullable().optional().describe("İsteğe bağlı https bağlantısı"),
});

export const ItemInputSchema = z.discriminatedUnion("type", [
  BookmarkInputSchema,
  QuestionInputSchema,
  PopupInputSchema,
]);

export type ItemInput = z.infer<typeof ItemInputSchema>;

// ---- Yardımcılar ----

export function newId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
  return `${prefix}_${random}`;
}

const TYPE_PREFIX: Record<ItemType, string> = { bookmark: "y", question: "s", popup: "p" };
const OPTION_IDS = ["a", "b", "c", "d", "e", "f", "g", "h"];

/** Kimliksiz öneriyi tam bir öğeye çevirir (kimlikleri atar, boş alanları temizler). Doğrulama yapmaz. */
export function itemFromInput(input: ItemInput, id = newId(TYPE_PREFIX[input.type])): unknown {
  const round = (n: number) => Math.round(n * 10) / 10;
  switch (input.type) {
    case "bookmark":
      return { id, type: "bookmark", at: round(input.at), title: input.title };
    case "question":
      return {
        id,
        type: "question",
        at: round(input.at),
        kind: input.kind,
        prompt: input.prompt,
        options: input.options.map((o, i) => ({ id: OPTION_IDS[i] ?? `o${i}`, text: o.text, correct: o.correct })),
        feedbackCorrect: input.feedbackCorrect ?? "",
        feedbackWrong: input.feedbackWrong ?? "",
        required: input.required ?? true,
        retryFrom: input.retryFrom == null ? null : round(input.retryFrom),
      };
    case "popup":
      return {
        id,
        type: "popup",
        at: round(input.at),
        duration: input.duration ?? 8,
        pause: input.pause ?? false,
        title: input.title ?? "",
        body: input.body,
        link: input.link ? input.link : null,
      };
  }
}

const FIELD_LABELS: Record<string, string> = {
  at: "Zaman",
  title: "Başlık",
  prompt: "Soru metni",
  options: "Seçenekler",
  text: "Seçenek",
  body: "Metin",
  link: "Bağlantı",
  duration: "Süre",
  retryFrom: "Tekrar izletme zamanı",
  kind: "Soru tipi",
  type: "Tür",
  videoId: "Video",
};

/** Zod hatalarını kullanıcıya gösterilecek Türkçe satırlara çevirir. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const key = [...issue.path].reverse().find((p) => typeof p === "string") as string | undefined;
    const label = key ? FIELD_LABELS[key] ?? key : "";
    return label ? `${label}: ${issue.message}` : issue.message;
  });
}

export type ItemCheck = { ok: true; item: Item } | { ok: false; errors: string[] };

/** Öğeyi doğrular; video süresi biliniyorsa zamanların süre içinde kaldığını da kontrol eder. */
export function checkItem(candidate: unknown, duration: number | null): ItemCheck {
  const parsed = ItemSchema.safeParse(candidate);
  if (!parsed.success) return { ok: false, errors: describeIssues(parsed.error) };
  const item = parsed.data;
  const errors: string[] = [];
  if (duration && item.at > duration + 0.5) {
    errors.push(`Zaman: ${formatTime(item.at)} videonun süresini (${formatTime(duration)}) aşıyor`);
  }
  if (item.type === "question" && item.retryFrom !== null && item.retryFrom > item.at) {
    errors.push("Tekrar izletme zamanı, sorunun zamanından önce olmalı");
  }
  return errors.length ? { ok: false, errors } : { ok: true, item };
}

const TR_MAP: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/** Proje adından klasör adı üretir: "Fotoğraf Çekimi 101" -> "fotograf-cekimi-101". */
export function slugify(text: string): string {
  const lower = text.toLocaleLowerCase("tr-TR");
  const mapped = Array.from(lower)
    .map((ch) => TR_MAP[ch] ?? ch)
    .join("")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "");
  const slug = mapped
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return slug || "proje";
}
