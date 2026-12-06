import { useState } from "preact/hooks";
import {
  checkItem,
  KIND_LABELS,
  newId,
  QUESTION_KINDS,
  TYPE_LABELS,
  type Item,
  type ItemType,
  type Option,
  type Popup,
  type Question,
  type QuestionKind,
} from "../shared/schema";
import { formatTime, parseTime } from "../shared/time";

export type DraftMode = "new" | "edit" | "suggestion";

export interface Draft {
  mode: DraftMode;
  item: Item;
}

export function blankItem(type: ItemType, at: number): Item {
  switch (type) {
    case "bookmark":
      return { id: newId("y"), type, at, title: "" };
    case "popup":
      return { id: newId("p"), type, at, duration: 8, pause: false, title: "", body: "", link: null };
    case "question":
      return {
        id: newId("s"),
        type,
        at,
        kind: "single",
        prompt: "",
        options: [
          { id: "a", text: "", correct: true },
          { id: "b", text: "", correct: false },
          { id: "c", text: "", correct: false },
        ],
        feedbackCorrect: "",
        feedbackWrong: "",
        required: true,
        retryFrom: null,
      };
  }
}

const TRUE_FALSE: Option[] = [
  { id: "a", text: "Doğru", correct: true },
  { id: "b", text: "Yanlış", correct: false },
];

function nextOptionId(options: Option[]): string {
  const used = new Set(options.map((o) => o.id));
  return "abcdefgh".split("").find((c) => !used.has(c)) ?? newId("o");
}

function TimeField({
  id,
  label,
  value,
  onChange,
  onNow,
  onGo,
  optional,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onNow: () => void;
  onGo?: () => void;
  optional?: boolean;
}) {
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <div class="time-field">
        <input
          id={id}
          value={value}
          placeholder={optional ? "boş bırakılabilir (ör. 1:05)" : "ör. 1:35"}
          inputMode="decimal"
          onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        />
        <button type="button" onClick={onNow} title="Videonun şu anki zamanını yaz">
          Şu an
        </button>
        {onGo && (
          <button type="button" onClick={onGo} title="Videoyu bu zamana götür">
            Git
          </button>
        )}
      </div>
    </div>
  );
}

/** Yer imi, soru ve pop-up'ı elle ekleme/düzenleme formu. */
export function ItemForm({
  draft,
  duration,
  getTime,
  onSeek,
  onCancel,
  onSave,
}: {
  draft: Draft;
  duration: number | null;
  getTime: () => number;
  onSeek: (seconds: number) => void;
  onCancel: () => void;
  onSave: (item: Item) => Promise<boolean>;
}) {
  const [item, setItem] = useState<Item>(draft.item);
  const [timeText, setTimeText] = useState(formatTime(draft.item.at));
  const [retryText, setRetryText] = useState(
    draft.item.type === "question" && draft.item.retryFrom !== null ? formatTime(draft.item.retryFrom) : "",
  );
  const [linkText, setLinkText] = useState(draft.item.type === "popup" ? draft.item.link ?? "" : "");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const patch = (changes: Partial<Question> | Partial<Popup> | { title?: string }) => setItem((current) => ({ ...current, ...changes }) as Item);
  const question = item.type === "question" ? item : null;
  const popup = item.type === "popup" ? item : null;
  const fid = (name: string) => `form-${name}`;

  const setKind = (kind: QuestionKind) => {
    if (!question) return;
    let options = question.options;
    if (kind === "truefalse") options = TRUE_FALSE;
    else if (question.kind === "truefalse") options = [...TRUE_FALSE.map((o) => ({ ...o, text: "" })), { id: "c", text: "", correct: false }];
    if (kind === "single" && options.filter((o) => o.correct).length !== 1) {
      const first = Math.max(0, options.findIndex((o) => o.correct));
      options = options.map((o, i) => ({ ...o, correct: i === first }));
    }
    patch({ kind, options });
  };

  const setOption = (index: number, changes: Partial<Option>) => {
    if (!question) return;
    let options = question.options.map((o, i) => (i === index ? { ...o, ...changes } : o));
    if (changes.correct && question.kind !== "multiple") options = options.map((o, i) => ({ ...o, correct: i === index }));
    patch({ options });
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    const at = parseTime(timeText);
    if (at === null) return setErrors(["Zaman: geçerli bir zaman girin (ör. 1:35 ya da 95)"]);
    const candidate: Record<string, unknown> = { ...item, at };
    if (question) {
      const retry = retryText.trim() ? parseTime(retryText) : null;
      if (retryText.trim() && retry === null) return setErrors(["Tekrar izletme zamanı: geçerli bir zaman girin"]);
      candidate.retryFrom = retry;
    }
    if (popup) candidate.link = linkText.trim() ? linkText.trim() : null;
    const result = checkItem(candidate, duration);
    if (!result.ok) return setErrors(result.errors);
    setErrors([]);
    setBusy(true);
    const saved = await onSave(result.item);
    setBusy(false);
    if (!saved) setErrors(["Kaydedilemedi; yukarıdaki hata mesajına bakın."]);
  };

  const heading =
    draft.mode === "suggestion"
      ? `Öneriyi düzenle: ${TYPE_LABELS[item.type]}`
      : draft.mode === "edit"
        ? `${TYPE_LABELS[item.type]} düzenle`
        : `Yeni ${TYPE_LABELS[item.type].toLocaleLowerCase("tr-TR")}`;

  return (
    <form class={`card item-form type-${item.type}`} onSubmit={submit} noValidate>
      <h2>{heading}</h2>
      <TimeField
        id={fid("zaman")}
        label="Zaman"
        value={timeText}
        onChange={setTimeText}
        onNow={() => setTimeText(formatTime(getTime()))}
        onGo={() => {
          const t = parseTime(timeText);
          if (t !== null) onSeek(t);
        }}
      />

      {item.type === "bookmark" && (
        <div class="field">
          <label for={fid("baslik")}>Başlık</label>
          <input id={fid("baslik")} value={item.title} maxLength={120} placeholder="ör. Giriş" onInput={(e) => patch({ title: (e.target as HTMLInputElement).value })} />
        </div>
      )}

      {question && (
        <>
          <div class="field">
            <label for={fid("tip")}>Soru tipi</label>
            <select id={fid("tip")} value={question.kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as QuestionKind)}>
              {QUESTION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div class="field">
            <label for={fid("soru")}>Soru metni</label>
            <textarea id={fid("soru")} rows={3} value={question.prompt} onInput={(e) => patch({ prompt: (e.target as HTMLTextAreaElement).value })} />
          </div>
          <fieldset class="field options-editor">
            <legend>Seçenekler {question.kind === "multiple" ? "(doğru olanların hepsini işaretleyin)" : "(doğru olanı işaretleyin)"}</legend>
            {question.options.map((option, index) => (
              <div class="option-row" key={option.id}>
                <input
                  type={question.kind === "multiple" ? "checkbox" : "radio"}
                  name={fid("dogru")}
                  checked={option.correct}
                  aria-label={`${index + 1}. seçenek doğru`}
                  onChange={(e) => setOption(index, { correct: (e.target as HTMLInputElement).checked })}
                />
                <input
                  value={option.text}
                  aria-label={`${index + 1}. seçenek`}
                  placeholder={`${index + 1}. seçenek`}
                  readOnly={question.kind === "truefalse"}
                  onInput={(e) => setOption(index, { text: (e.target as HTMLInputElement).value })}
                />
                {question.kind !== "truefalse" && question.options.length > 2 && (
                  <button type="button" class="link danger" onClick={() => patch({ options: question.options.filter((_, i) => i !== index) })}>
                    Sil
                  </button>
                )}
              </div>
            ))}
            {question.kind !== "truefalse" && question.options.length < 8 && (
              <button
                type="button"
                class="link"
                onClick={() => patch({ options: [...question.options, { id: nextOptionId(question.options), text: "", correct: false }] })}
              >
                + Seçenek ekle
              </button>
            )}
          </fieldset>
          <div class="field">
            <label for={fid("dogru-geri")}>Doğru cevapta gösterilecek not (isteğe bağlı)</label>
            <input id={fid("dogru-geri")} value={question.feedbackCorrect} onInput={(e) => patch({ feedbackCorrect: (e.target as HTMLInputElement).value })} />
          </div>
          <div class="field">
            <label for={fid("yanlis-geri")}>Yanlış cevapta gösterilecek açıklama (isteğe bağlı)</label>
            <textarea id={fid("yanlis-geri")} rows={2} value={question.feedbackWrong} onInput={(e) => patch({ feedbackWrong: (e.target as HTMLTextAreaElement).value })} />
          </div>
          <TimeField
            id={fid("tekrar")}
            label="Yanlış cevapta tekrar izletilecek yer (isteğe bağlı)"
            value={retryText}
            optional
            onChange={setRetryText}
            onNow={() => setRetryText(formatTime(getTime()))}
          />
          <label class="check">
            <input type="checkbox" checked={question.required} onChange={(e) => patch({ required: (e.target as HTMLInputElement).checked })} />
            Zorunlu: cevaplanmadan ileri sarılamasın
          </label>
        </>
      )}

      {popup && (
        <>
          <div class="field">
            <label for={fid("p-baslik")}>Başlık (isteğe bağlı)</label>
            <input id={fid("p-baslik")} value={popup.title} maxLength={120} onInput={(e) => patch({ title: (e.target as HTMLInputElement).value })} />
          </div>
          <div class="field">
            <label for={fid("p-metin")}>Metin</label>
            <textarea id={fid("p-metin")} rows={3} value={popup.body} onInput={(e) => patch({ body: (e.target as HTMLTextAreaElement).value })} />
          </div>
          <div class="field">
            <label for={fid("p-baglanti")}>Bağlantı (isteğe bağlı)</label>
            <input id={fid("p-baglanti")} value={linkText} placeholder="https://" onInput={(e) => setLinkText((e.target as HTMLInputElement).value)} />
          </div>
          <div class="field inline">
            <label for={fid("p-sure")}>Ekranda kalma süresi (saniye)</label>
            <input
              id={fid("p-sure")}
              type="number"
              min={1}
              max={600}
              value={popup.duration}
              onInput={(e) => patch({ duration: Number((e.target as HTMLInputElement).value) })}
            />
          </div>
          <label class="check">
            <input type="checkbox" checked={popup.pause} onChange={(e) => patch({ pause: (e.target as HTMLInputElement).checked })} />
            Kart çıkınca videoyu durdur
          </label>
        </>
      )}

      {errors.length > 0 && (
        <ul class="form-errors" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div class="actions">
        <button type="submit" class="primary" disabled={busy}>
          {draft.mode === "suggestion" ? "Kaydet ve onayla" : "Kaydet"}
        </button>
        <button type="button" onClick={onCancel}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}
