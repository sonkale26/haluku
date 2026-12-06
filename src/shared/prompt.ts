import { formatTime } from "./time";
import { sortItems, summarizeItem, TYPE_LABELS, type Project, type Suggestion } from "./schema";

/** Claude'un öneri üretirken uyacağı kurallar. MCP aracı da kopyala-yapıştır istemi de bunu kullanır. */
export const GUIDANCE = `Öneri kuralları:
1. Soruları videoda ilgili konu ANLATILDIKTAN HEMEN SONRAKİ saniyeye yerleştir; konu anlatılmadan önce soru sorma.
2. Soru tipini içeriğe göre sen seç:
   - "single": tek doğru cevaplı, 3-4 seçenekli soru (en sık kullanılan).
   - "multiple": birden çok ifadenin doğru olduğu durumlar.
   - "truefalse": tek ve net bir iddia; seçenekler tam olarak "Doğru" ve "Yanlış".
3. Çeldiriciler inandırıcı ve doğru cevapla benzer uzunlukta olsun; "hepsi" ya da "hiçbiri" kullanma.
4. feedbackCorrect kısa bir onay, feedbackWrong doğru cevabı kısaca açıklayan metin olsun.
5. retryFrom: yanlış cevapta tekrar izletilecek bölümün başladığı saniye (sorunun zamanından önce).
6. Varsayılan sıklık: yaklaşık 1-3 dakikada bir soru; kullanıcı başka bir sayı isterse ona uy.
7. Pop-up (popup): önemli bir terim ya da kavram için 1-2 cümlelik bilgi kartı, 6-10 saniye, videoyu durdurmasın.
8. Yer imi (bookmark): her ana bölümün başladığı saniye ve kısa başlık.
9. Zamanlar saniye cinsinden sayı olsun ve video süresini aşmasın. İlk 10 saniyeye soru koyma.
10. Metin zaman damgası içermiyorsa konumları metindeki yere göre orantılı tahmin et ve bunu belirt.
11. Metnin dilinde yaz (Türkçe metin için Türkçe).`;

export const OUTPUT_EXAMPLE = `{
  "konum_tahmini": false,
  "oneriler": [
    { "type": "bookmark", "at": 0, "title": "Giriş" },
    {
      "type": "question", "at": 95, "kind": "single",
      "prompt": "Soru metni?",
      "options": [
        { "text": "Doğru seçenek", "correct": true },
        { "text": "Çeldirici 1", "correct": false },
        { "text": "Çeldirici 2", "correct": false }
      ],
      "feedbackCorrect": "Doğru!",
      "feedbackWrong": "Doğru cevap ... çünkü ...",
      "retryFrom": 60
    },
    { "type": "popup", "at": 130, "duration": 8, "title": "Terim", "body": "Kısa açıklama." }
  ]
}`;

export function describeProjectForClaude(project: Project, suggestions: Suggestion[] = []): string {
  const duration = project.video.duration ? `${Math.round(project.video.duration)} saniye (${formatTime(project.video.duration)})` : "bilinmiyor (editörde video bir kez açılınca öğrenilir)";
  const lines = [
    `Proje: ${project.title} (kimlik: ${project.id})`,
    `YouTube video kimliği: ${project.video.videoId}`,
    `Video süresi: ${duration}`,
  ];
  const items = sortItems(project.items);
  if (items.length) {
    lines.push("Projede zaten olan öğeler (tekrarlama):");
    for (const item of items) lines.push(`- ${formatTime(item.at)} ${TYPE_LABELS[item.type]}: ${summarizeItem(item)}`);
  }
  if (suggestions.length) {
    lines.push("Onay bekleyen öneriler:");
    for (const s of suggestions) lines.push(`- [${s.item.id}] ${formatTime(s.item.at)} ${TYPE_LABELS[s.item.type]}: ${summarizeItem(s.item)}`);
  }
  return lines.join("\n");
}

/** Kopyala-yapıştır yöntemi için Claude'a verilecek tam istem. */
export function buildClaudePrompt(project: Project, text: string): string {
  const body = text.trim()
    ? `Videonun metni:\n"""\n${text.trim()}\n"""`
    : "Videonun metni henüz eklenmedi. Metni bu mesajın sonuna yapıştır.";
  return [
    "Bir YouTube videosu için etkileşimli öğe önerileri hazırlamanı istiyorum: bilgi kontrolü soruları, pop-up bilgi kartları ve yer imleri.",
    "",
    describeProjectForClaude(project),
    "",
    GUIDANCE,
    "",
    "Cevabını YALNIZCA şu biçimde, tek bir JSON kod bloğu olarak ver:",
    "```json",
    OUTPUT_EXAMPLE,
    "```",
    "",
    body,
  ].join("\n");
}

export interface ExtractedSuggestions {
  items: unknown[];
  estimatedPosition: boolean;
}

/** Claude'un cevabından JSON'u çıkarır: kod bloğu, { "oneriler": [...] } nesnesi ya da doğrudan dizi kabul edilir. */
export function extractSuggestions(raw: string): ExtractedSuggestions {
  const text = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  let candidate = fenced ? fenced[1].trim() : text;
  if (!fenced) {
    const first = candidate.search(/[[{]/);
    if (first > 0) candidate = candidate.slice(first);
  }
  let data: unknown;
  try {
    data = JSON.parse(candidate);
  } catch {
    throw new Error("Cevapta geçerli bir JSON bulunamadı. Claude'un cevabındaki JSON kod bloğunun tamamını yapıştırın.");
  }
  if (Array.isArray(data)) return { items: data, estimatedPosition: false };
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const list = obj.oneriler ?? obj.suggestions ?? obj.items;
    if (Array.isArray(list)) return { items: list, estimatedPosition: obj.konum_tahmini === true };
  }
  throw new Error('JSON içinde "oneriler" listesi bulunamadı.');
}
