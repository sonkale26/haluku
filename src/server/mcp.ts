import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ItemInputSchema, TYPE_LABELS } from "../shared/schema";
import { describeProjectForClaude, GUIDANCE } from "../shared/prompt";
import { formatTime } from "../shared/time";
import { ProjectStore, StoreError } from "./store";

export interface McpOptions {
  version: string;
  /** Editörün adresi; yerel web sunucusu açılamadıysa null. */
  editorUrl: () => string | null;
}

const INSTRUCTIONS = `haluku, YouTube videolarına bilgi kontrolü soruları, pop-up bilgi kartları ve yer imleri ekleyen yerel bir editördür.
Kullanıcı bir videoya soru ya da içerik önermeni istediğinde:
1. projeleri_listele ile projeyi bul (kullanıcı adını söylemediyse sor ya da en son güncelleneni öner).
2. proje_oku ile video süresini, mevcut öğeleri ve öneri kurallarını öğren.
3. Videonun metnini kullanıcı sohbete yapıştırdıysa onu kullan; yoksa metin_oku ile editöre kaydedilmiş metni oku. Sohbete yapıştırılan metni ileride kullanmak için metin_kaydet ile kaydedebilirsin.
4. Önerileri oneri_ekle ile kaydet. Öneriler doğrudan projeye girmez; kullanıcı editörde onaylar, düzenler ya da siler.
5. Kullanıcı bir öneride değişiklik isterse oneri_guncelle, istemediği öneriler için oneri_sil kullan.`;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const ok = (data: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });

function fail(error: unknown): ToolResult {
  const message =
    error instanceof StoreError
      ? [error.message, ...error.details.map((d) => `- ${d}`)].join("\n")
      : `Beklenmeyen hata: ${(error as Error)?.message ?? String(error)}`;
  return { isError: true, content: [{ type: "text", text: message }] };
}

async function guard(task: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return ok(await task());
  } catch (error) {
    return fail(error);
  }
}

const projectId = z.string().describe("Projenin kimliği (projeleri_listele sonucundaki id)");

export function createMcpServer(store: ProjectStore, options: McpOptions): McpServer {
  const server = new McpServer({ name: "haluku", version: options.version }, { instructions: INSTRUCTIONS });
  const editor = (id?: string) => {
    const base = options.editorUrl();
    if (!base) return "Editör açılamadı (port kullanımda olabilir). Claude Desktop > Ayarlar > Extensions > haluku bölümünden portu değiştirin.";
    return id ? `${base}/duzenle/${id}` : base;
  };

  server.registerTool(
    "projeleri_listele",
    {
      title: "Projeleri listele",
      description: "Veri klasöründeki haluku projelerini (video, öğe ve öneri sayılarıyla) listeler.",
      annotations: { readOnlyHint: true },
    },
    () =>
      guard(async () => ({
        editor: editor(),
        projeler: await store.list(),
      })),
  );

  server.registerTool(
    "proje_oku",
    {
      title: "Projeyi oku",
      description:
        "Bir projenin video süresini, mevcut öğelerini, onay bekleyen önerilerini ve öneri kurallarını getirir. Öneri hazırlamadan önce çağır.",
      inputSchema: { proje_id: projectId },
      annotations: { readOnlyHint: true },
    },
    ({ proje_id }) =>
      guard(async () => {
        const { project, suggestions, text } = await store.read(proje_id);
        return {
          ozet: describeProjectForClaude(project, suggestions),
          video: project.video,
          ogeler: project.items,
          oneriler: suggestions.map((s) => ({ ...s.item, kaynak: s.source, konum_tahmini: s.estimatedPosition })),
          kayitli_metin_karakter: text.length,
          kurallar: GUIDANCE,
          editor: editor(project.id),
        };
      }),
  );

  server.registerTool(
    "metin_oku",
    {
      title: "Video metnini oku",
      description: "Editörde projeye kaydedilmiş video metnini (transkript, altyazı ya da ders notu) getirir.",
      inputSchema: { proje_id: projectId },
      annotations: { readOnlyHint: true },
    },
    ({ proje_id }) =>
      guard(async () => {
        const text = await store.readProjectText(proje_id);
        if (!text.trim()) {
          return {
            metin: "",
            not: "Bu projeye kayıtlı metin yok. Kullanıcıdan metni sohbete yapıştırmasını ya da editördeki Metin bölümüne eklemesini iste.",
          };
        }
        return { metin: text };
      }),
  );

  server.registerTool(
    "metin_kaydet",
    {
      title: "Video metnini kaydet",
      description: "Sohbete yapıştırılan video metnini projeye kaydeder (sonraki önerilerde tekrar kullanmak için).",
      inputSchema: { proje_id: projectId, metin: z.string().describe("Kaydedilecek metin") },
    },
    ({ proje_id, metin }) =>
      guard(async () => {
        await store.setText(proje_id, metin);
        return { kaydedildi: true, karakter: metin.length };
      }),
  );

  server.registerTool(
    "oneri_ekle",
    {
      title: "Öneri ekle",
      description:
        "Soru, pop-up ya da yer imi önerilerini projenin onay listesine ekler. Öneriler kullanıcı editörde onaylayana kadar yayınlanmaz. Zamanlar saniye cinsindendir; proje_oku sonucundaki kurallara uy.",
      inputSchema: {
        proje_id: projectId,
        oneriler: z.array(ItemInputSchema).min(1).describe("Eklenecek öneriler"),
        konum_tahmini: z
          .boolean()
          .optional()
          .describe("Metin zaman damgası içermediği için konumlar tahminiyse true"),
        not: z.string().optional().describe("Kullanıcıya gösterilecek kısa not (isteğe bağlı)"),
      },
    },
    ({ proje_id, oneriler, konum_tahmini, not }) =>
      guard(async () => {
        const result = await store.addSuggestions(proje_id, oneriler, {
          source: "claude",
          estimatedPosition: konum_tahmini ?? false,
          note: not,
        });
        return {
          eklenen: result.added.length,
          oneriler: result.added.map((s) => ({
            id: s.item.id,
            tur: TYPE_LABELS[s.item.type],
            zaman: formatTime(s.item.at),
          })),
          hatalar: result.errors,
          editor: editor(proje_id),
          sonraki_adim: "Kullanıcıya önerileri editörde onaylayabileceğini söyle.",
        };
      }),
  );

  server.registerTool(
    "oneri_guncelle",
    {
      title: "Öneriyi güncelle",
      description: "Onay bekleyen bir önerinin içeriğini değiştirir (ör. soruyu zorlaştırmak, zamanı kaydırmak).",
      inputSchema: {
        proje_id: projectId,
        oneri_id: z.string().describe("Güncellenecek önerinin kimliği"),
        oneri: ItemInputSchema.describe("Önerinin yeni hâli (tüm alanlarıyla)"),
      },
    },
    ({ proje_id, oneri_id, oneri }) =>
      guard(async () => {
        const updated = await store.updateSuggestion(proje_id, oneri_id, oneri);
        return { guncellendi: updated.item.id, zaman: formatTime(updated.item.at) };
      }),
  );

  server.registerTool(
    "oneri_sil",
    {
      title: "Öneriyi sil",
      description: 'Onay bekleyen bir öneriyi siler. Tüm önerileri silmek için oneri_id olarak "hepsi" gönder.',
      inputSchema: {
        proje_id: projectId,
        oneri_id: z.string().describe('Silinecek önerinin kimliği ya da "hepsi"'),
      },
      annotations: { destructiveHint: true },
    },
    ({ proje_id, oneri_id }) =>
      guard(async () => ({ silinen: await store.removeSuggestion(proje_id, oneri_id) })),
  );

  return server;
}
