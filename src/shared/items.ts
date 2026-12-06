/* Doğrulama kütüphanesi (zod) gerektirmeyen yardımcılar: izleyici ekranı bunları kullanır, böylece küçük kalır. */
import type { Item, ItemType, QuestionKind } from "./schema";

const TYPE_ORDER: Record<ItemType, number> = { bookmark: 0, popup: 1, question: 2 };

export function sortItems<T extends Item>(items: T[]): T[] {
  return [...items].sort((a, b) => a.at - b.at || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);
}

export const TYPE_LABELS: Record<ItemType, string> = {
  bookmark: "Yer imi",
  question: "Soru",
  popup: "Pop-up",
};

export const KIND_LABELS: Record<QuestionKind, string> = {
  single: "Tek doğru",
  multiple: "Çok doğru",
  truefalse: "Doğru / Yanlış",
};

export function summarizeItem(item: Item): string {
  switch (item.type) {
    case "bookmark":
      return item.title;
    case "question":
      return item.prompt;
    case "popup":
      return item.title ? `${item.title}: ${item.body}` : item.body;
  }
}
