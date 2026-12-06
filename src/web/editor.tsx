import { render, type ComponentChildren } from "preact";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { KIND_LABELS, sortItems, summarizeItem, TYPE_LABELS, type Item, type ItemType, type Project, type Suggestion } from "../shared/schema";
import { formatTime } from "../shared/time";
import { thumbnailUrl } from "../shared/youtube";
import { api, ApiError, onServerChange, type ProjectSummary, type ServerStatus } from "./api";
import { blankItem, ItemForm, type Draft } from "./item-form";
import { createYouTubePlayer, type VideoPlayer } from "./yt";
import { copyText, ErrorBox, Modal, Notice } from "./ui";

function useServerStatus(): ServerStatus | null {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  useEffect(() => {
    api.status().then(setStatus).catch(() => setStatus(null));
  }, []);
  return status;
}

function ClaudeBadge({ status }: { status: ServerStatus | null }) {
  if (!status) return null;
  return status.claudeBaglantisi ? (
    <span class="badge ok" title="Claude Desktop bu editörle konuşabiliyor">
      Claude bağlantısı açık
    </span>
  ) : (
    <span class="badge muted" title="Editör baslat.bat ile açıldı; Claude için kopyala-yapıştır kullanın">
      Claude bağlantısı yok
    </span>
  );
}

function countsText(p: ProjectSummary): string {
  const parts = [
    p.counts.question && `${p.counts.question} soru`,
    p.counts.popup && `${p.counts.popup} pop-up`,
    p.counts.bookmark && `${p.counts.bookmark} yer imi`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Henüz öğe yok";
}

function ProjectList() {
  const status = useServerStatus();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    api.list().then(setProjects).catch(setError);
  }, []);

  useEffect(() => {
    load();
    return onServerChange(() => load());
  }, [load]);

  const create = async (event: Event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.create(link, title);
      const query = result.uyari ? `?uyari=${encodeURIComponent(result.uyari)}` : "";
      window.location.href = `/duzenle/${encodeURIComponent(result.project.id)}${query}`;
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const remove = async (project: ProjectSummary) => {
    if (!window.confirm(`"${project.title}" silinsin mi?\nProje, veri klasöründeki _silinenler klasörüne taşınır.`)) return;
    try {
      await api.remove(project.id);
      load();
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div class="page">
      <header class="topbar">
        <h1>haluku</h1>
        <span class="muted">YouTube videolarına soru, pop-up ve yer imi ekleyin</span>
        <ClaudeBadge status={status} />
      </header>

      <section class="card">
        <h2>Yeni proje</h2>
        <form class="new-project" onSubmit={create}>
          <div class="field">
            <label for="link">YouTube bağlantısı</label>
            <input
              id="link"
              required
              value={link}
              placeholder="https://www.youtube.com/watch?v=…"
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
            />
          </div>
          <div class="field">
            <label for="ad">Proje adı (isteğe bağlı)</label>
            <input id="ad" value={title} placeholder="Boş bırakılırsa videonun adı kullanılır" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
          </div>
          <button type="submit" class="primary" disabled={busy || !link.trim()}>
            {busy ? "Oluşturuluyor…" : "Proje oluştur"}
          </button>
        </form>
        <ErrorBox error={error} onClose={() => setError(null)} />
      </section>

      <section>
        <h2>Projeler</h2>
        {projects === null && <p class="muted">Yükleniyor…</p>}
        {projects?.length === 0 && <p class="muted">Henüz proje yok. Yukarıya bir YouTube bağlantısı yapıştırarak başlayın.</p>}
        {projects && projects.length > 0 && (
          <ul class="project-grid">
            {projects.map((p) => (
              <li class="card project-card" key={p.id}>
                <img
                  src={thumbnailUrl(p.videoId)}
                  alt=""
                  loading="lazy"
                  onError={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = "hidden")}
                />
                <div class="project-body">
                  <h3>{p.title}</h3>
                  <p class="muted">
                    {countsText(p)}
                    {p.duration ? ` · ${formatTime(p.duration)}` : ""}
                  </p>
                  {p.suggestions > 0 && <span class="badge suggestion">{p.suggestions} öneri onay bekliyor</span>}
                  <div class="actions">
                    <a class="button primary" href={`/duzenle/${encodeURIComponent(p.id)}`}>
                      Düzenle
                    </a>
                    <a class="button" href={`/oynat/${encodeURIComponent(p.id)}`} target="_blank" rel="noopener">
                      Önizle
                    </a>
                    <button type="button" class="link danger" onClick={() => remove(p)}>
                      Sil
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {status && <footer class="muted">Projeler şu klasörde saklanıyor: {status.veriKlasoru}</footer>}
    </div>
  );
}

function PromptModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [prompt, setPrompt] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    api.prompt(projectId).then(setPrompt).catch(setError);
  }, [projectId]);
  return (
    <Modal title="Claude için istem" onClose={onClose}>
      <p>
        Bu metni kopyalayıp Claude'a (Claude Desktop ya da claude.ai) yeni bir sohbette yapıştırın. Claude'un verdiği JSON cevabını{" "}
        <strong>Cevabı içe aktar</strong> ile ekleyin.
      </p>
      <ErrorBox error={error} />
      <textarea class="prompt-text" readOnly rows={14} value={prompt ?? "Hazırlanıyor…"} />
      <div class="actions">
        <button
          type="button"
          class="primary"
          disabled={!prompt}
          onClick={async () => setCopied(await copyText(prompt ?? ""))}
        >
          {copied ? "Kopyalandı ✓" : "Kopyala"}
        </button>
        <button type="button" onClick={onClose}>
          Kapat
        </button>
      </div>
    </Modal>
  );
}

function ImportModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<{ eklenen: number; hatalar: string[] } | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.importAnswer(projectId, text));
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  };
  return (
    <Modal title="Claude'un cevabını içe aktar" onClose={onClose}>
      <p>Claude'un cevabını (JSON kod bloğu dahil) aşağıya yapıştırın. Öneriler onayınıza düşer.</p>
      <textarea class="prompt-text" rows={12} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      <ErrorBox error={error} />
      {result && (
        <Notice tone={result.hatalar.length ? "warn" : "ok"}>
          {result.eklenen} öneri eklendi.
          {result.hatalar.length > 0 && (
            <ul>
              {result.hatalar.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}
      <div class="actions">
        <button type="button" class="primary" disabled={busy || !text.trim()} onClick={submit}>
          İçe aktar
        </button>
        <button type="button" onClick={onClose}>
          Kapat
        </button>
      </div>
    </Modal>
  );
}

function ItemRow({
  item,
  onGo,
  children,
}: {
  item: Item;
  onGo: () => void;
  children: ComponentChildren;
}) {
  return (
    <li class={`item-row type-${item.type}`}>
      <button type="button" class="time" onClick={onGo} title="Videoyu bu ana götür">
        {formatTime(item.at)}
      </button>
      <span class={`badge type-${item.type}`}>
        {TYPE_LABELS[item.type]}
        {item.type === "question" ? ` · ${KIND_LABELS[item.kind]}` : ""}
      </span>
      <span class="summary">{summarizeItem(item)}</span>
      <span class="row-actions">{children}</span>
    </li>
  );
}

function Editor({ id }: { id: string }) {
  const status = useServerStatus();
  const [project, setProject] = useState<Project | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [text, setText] = useState("");
  const [textDirty, setTextDirty] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(new URLSearchParams(window.location.search).get("uyari"));
  const [draft, setDraft] = useState<Draft & { suggestionId?: string } | null>(null);
  const [modal, setModal] = useState<"prompt" | "import" | null>(null);
  const [time, setTime] = useState(0);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [titleText, setTitleText] = useState("");
  const videoRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<VideoPlayer | null>(null);
  const projectRef = useRef<Project | null>(null);
  projectRef.current = project;
  const textDirtyRef = useRef(false);
  textDirtyRef.current = textDirty;

  const refresh = useCallback(async () => {
    try {
      const bundle = await api.read(id);
      setSuggestions(bundle.suggestions);
      if (!projectRef.current || bundle.project.revision !== projectRef.current.revision) {
        setProject(bundle.project);
        setTitleText(bundle.project.title);
      }
      if (!textDirtyRef.current) setText(bundle.text);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    void refresh();
    const stop = onServerChange((change) => {
      if (change.projectId === id) void refresh();
    });
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      stop();
      window.removeEventListener("focus", onFocus);
    };
  }, [id, refresh]);

  const persist = async (next: Project): Promise<boolean> => {
    setError(null);
    try {
      const saved = await api.save(next);
      setProject(saved);
      setTitleText(saved.title);
      return true;
    } catch (err) {
      setError(err);
      if (err instanceof ApiError && err.status === 409) await refresh();
      return false;
    }
  };

  const videoId = project?.video.videoId;
  useEffect(() => {
    if (!videoId || !videoRef.current) return;
    let disposed = false;
    let durationSaved = false;
    createYouTubePlayer(videoRef.current, videoId, { controls: true }, { onError: setVideoError })
      .then((player) => {
        if (disposed) return player.destroy();
        playerRef.current = player;
      })
      .catch((err: Error) => setVideoError(err.message));
    const handle = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      setTime(player.time());
      const d = Math.round(player.duration() * 10) / 10;
      const current = projectRef.current;
      if (!durationSaved && d > 0 && current && (!current.video.duration || Math.abs(current.video.duration - d) > 1)) {
        durationSaved = true;
        void persist({ ...current, video: { ...current.video, duration: d } });
      }
    }, 250);
    return () => {
      disposed = true;
      clearInterval(handle);
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId]);

  const now = () => Math.round((playerRef.current?.time() ?? time) * 10) / 10;
  const seek = (seconds: number) => {
    playerRef.current?.seek(seconds);
    setTime(seconds);
  };

  const startNew = (type: ItemType) => {
    playerRef.current?.pause();
    setDraft({ mode: "new", item: blankItem(type, now()) });
  };

  const saveDraft = async (item: Item): Promise<boolean> => {
    if (!project || !draft) return false;
    if (draft.mode === "suggestion" && draft.suggestionId) {
      try {
        const saved = await api.approve(project.id, draft.suggestionId, item);
        setProject(saved);
        setDraft(null);
        await refresh();
        return true;
      } catch (err) {
        setError(err);
        return false;
      }
    }
    const items = draft.mode === "edit" ? project.items.map((i) => (i.id === item.id ? item : i)) : [...project.items, item];
    const ok = await persist({ ...project, items });
    if (ok) setDraft(null);
    return ok;
  };

  const removeItem = async (item: Item) => {
    if (!project || !window.confirm(`Bu ${TYPE_LABELS[item.type].toLocaleLowerCase("tr-TR")} silinsin mi?\n${summarizeItem(item)}`)) return;
    await persist({ ...project, items: project.items.filter((i) => i.id !== item.id) });
    if (draft?.item.id === item.id) setDraft(null);
  };

  const suggestionAction = async (task: () => Promise<unknown>) => {
    setError(null);
    try {
      await task();
      await refresh();
    } catch (err) {
      setError(err);
    }
  };

  const saveText = async () => {
    if (!project) return;
    try {
      await api.saveText(project.id, text);
      setTextDirty(false);
      setNotice("Metin kaydedildi. Claude artık bu metni okuyabilir.");
    } catch (err) {
      setError(err);
    }
  };

  if (!project) {
    return (
      <div class="page">
        <a href="/" class="back">
          ← Projeler
        </a>
        <ErrorBox error={error} />
        {!error && <p class="muted">Yükleniyor…</p>}
      </div>
    );
  }

  const duration = project.video.duration;
  const items = sortItems(project.items);

  return (
    <div class="page editor">
      <header class="topbar">
        <a href="/" class="back">
          ← Projeler
        </a>
        <input
          class="title-input"
          aria-label="Proje adı"
          value={titleText}
          onInput={(e) => setTitleText((e.target as HTMLInputElement).value)}
          onBlur={() => {
            if (titleText.trim() && titleText.trim() !== project.title) void persist({ ...project, title: titleText.trim() });
            else setTitleText(project.title);
          }}
        />
        <ClaudeBadge status={status} />
        <a class="button primary" href={`/oynat/${encodeURIComponent(project.id)}`} target="_blank" rel="noopener">
          Önizle ▶
        </a>
      </header>

      {notice && (
        <Notice tone="warn" onClose={() => setNotice(null)}>
          {notice}
        </Notice>
      )}
      <ErrorBox error={error} onClose={() => setError(null)} />

      <div class="editor-grid">
        <div class="editor-video">
          <div class="video-frame">
            <p class="video-placeholder">Video yükleniyor…</p>
            <div class="video-host" ref={videoRef} />
          </div>
          {videoError && <div class="alert error">{videoError}</div>}
          {duration ? (
            <div
              class="timeline"
              title="Videoda bir yere gitmek için tıklayın"
              onClick={(event) => {
                const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                seek(((event.clientX - rect.left) / rect.width) * duration);
              }}
            >
              <div class="timeline-fill" style={{ width: `${Math.min(100, (time / duration) * 100)}%` }} />
              {items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  class={`timeline-marker type-${item.type}`}
                  style={{ left: `${Math.min(100, (item.at / duration) * 100)}%` }}
                  title={`${formatTime(item.at)} · ${TYPE_LABELS[item.type]}: ${summarizeItem(item)}`}
                  aria-label={`${formatTime(item.at)} ${TYPE_LABELS[item.type]} düzenle`}
                  onClick={(event) => {
                    event.stopPropagation();
                    seek(item.at);
                    setDraft({ mode: "edit", item });
                  }}
                />
              ))}
              {suggestions.map((s) => (
                <span
                  key={s.item.id}
                  class="timeline-marker suggestion"
                  style={{ left: `${Math.min(100, (s.item.at / duration) * 100)}%` }}
                  title={`Öneri · ${formatTime(s.item.at)} · ${TYPE_LABELS[s.item.type]}`}
                />
              ))}
            </div>
          ) : (
            <p class="muted small">Zaman çizelgesi, video süresi öğrenilince görünür.</p>
          )}
          <div class="add-row">
            <span class="now">Şu an: {formatTime(time)}</span>
            <button type="button" class="add add-question" onClick={() => startNew("question")}>
              + Soru
            </button>
            <button type="button" class="add add-popup" onClick={() => startNew("popup")}>
              + Pop-up
            </button>
            <button type="button" class="add add-bookmark" onClick={() => startNew("bookmark")}>
              + Yer imi
            </button>
          </div>
        </div>

        <div class="editor-side">
          {draft ? (
            <ItemForm
              key={`${draft.mode}-${draft.item.id}`}
              draft={draft}
              duration={duration}
              getTime={now}
              onSeek={seek}
              onCancel={() => setDraft(null)}
              onSave={saveDraft}
            />
          ) : (
            <section class="card help">
              <h2>Nasıl eklenir?</h2>
              <ol>
                <li>Videoyu soru, bilgi kartı ya da bölüm eklemek istediğiniz ana getirin.</li>
                <li>
                  <strong>+ Soru</strong>, <strong>+ Pop-up</strong> ya da <strong>+ Yer imi</strong> düğmesine basın; zaman otomatik dolar.
                </li>
                <li>Formu doldurup kaydedin. Öğeleri aşağıdaki listeden ya da zaman çizelgesindeki işaretlerden düzenleyebilirsiniz.</li>
              </ol>
              <label class="check">
                <input
                  type="checkbox"
                  checked={project.settings.preventSkippingRequired}
                  onChange={(e) =>
                    void persist({ ...project, settings: { ...project.settings, preventSkippingRequired: (e.target as HTMLInputElement).checked } })
                  }
                />
                Zorunlu sorular cevaplanmadan ileri sarılamasın
              </label>
            </section>
          )}
        </div>
      </div>

      {suggestions.length > 0 && (
        <section class="card suggestions">
          <header class="section-head">
            <h2>Öneriler ({suggestions.length}) — onayınızı bekliyor</h2>
            <div class="actions">
              <button type="button" class="primary" onClick={() => void suggestionAction(() => api.approveAll(project.id))}>
                Tümünü onayla
              </button>
              <button
                type="button"
                class="link danger"
                onClick={() => window.confirm("Tüm öneriler silinsin mi?") && void suggestionAction(() => api.rejectSuggestion(project.id, "hepsi"))}
              >
                Tümünü sil
              </button>
            </div>
          </header>
          <ul class="item-list">
            {suggestions.map((s) => (
              <ItemRow key={s.item.id} item={s.item} onGo={() => seek(s.item.at)}>
                {s.source === "claude" ? <span class="badge suggestion">Claude</span> : <span class="badge suggestion">İçe aktarıldı</span>}
                {s.estimatedPosition && <span class="badge warn" title="Metinde zaman bilgisi yoktu; konumu kontrol edin">Konum tahmini</span>}
                <button type="button" class="primary small" onClick={() => void suggestionAction(() => api.approve(project.id, s.item.id))}>
                  Onayla
                </button>
                <button
                  type="button"
                  class="small"
                  onClick={() => {
                    seek(s.item.at);
                    setDraft({ mode: "suggestion", item: s.item, suggestionId: s.item.id });
                  }}
                >
                  Düzenle
                </button>
                <button type="button" class="link danger small" onClick={() => void suggestionAction(() => api.rejectSuggestion(project.id, s.item.id))}>
                  Sil
                </button>
              </ItemRow>
            ))}
          </ul>
        </section>
      )}

      <section class="card">
        <h2>Öğeler ({items.length})</h2>
        {items.length === 0 ? (
          <p class="muted">Henüz öğe yok. Videonun üstündeki düğmelerle ekleyin ya da Claude'dan öneri isteyin.</p>
        ) : (
          <ul class="item-list">
            {items.map((item) => (
              <ItemRow key={item.id} item={item} onGo={() => seek(item.at)}>
                {item.type === "question" && item.required && <span class="badge muted">Zorunlu</span>}
                <button type="button" class="small" onClick={() => setDraft({ mode: "edit", item })}>
                  Düzenle
                </button>
                <button type="button" class="link danger small" onClick={() => void removeItem(item)}>
                  Sil
                </button>
              </ItemRow>
            ))}
          </ul>
        )}
      </section>

      <div class="editor-bottom">
        <section class="card claude-box">
          <h2>Claude ile öneri al</h2>
          {status?.claudeBaglantisi ? (
            <p>
              Claude Desktop'ta yeni bir sohbet açıp örneğin şunu yazın:{" "}
              <code>haluku'daki "{project.title}" projesine metne göre 5 soru öner</code>. Öneriler bu sayfada "Öneriler" bölümünde belirir.
            </p>
          ) : (
            <p>Claude bağlantısı yok. İstemi kopyalayıp Claude'a yapıştırın, gelen cevabı içe aktarın.</p>
          )}
          <div class="actions">
            <button type="button" onClick={() => setModal("prompt")}>
              Claude için istem
            </button>
            <button type="button" onClick={() => setModal("import")}>
              Cevabı içe aktar
            </button>
          </div>
        </section>

        <section class="card">
          <h2>Video metni</h2>
          <p class="muted small">
            Transkripti, altyazıyı (SRT/VTT) ya da ders notunu yapıştırın. Zaman damgalı metin, soruların doğru saniyeye yerleşmesini sağlar.
          </p>
          <textarea
            rows={7}
            value={text}
            aria-label="Video metni"
            onInput={(e) => {
              setText((e.target as HTMLTextAreaElement).value);
              setTextDirty(true);
            }}
          />
          <button type="button" disabled={!textDirty} onClick={() => void saveText()}>
            Metni kaydet
          </button>
        </section>
      </div>

      {modal === "prompt" && <PromptModal projectId={project.id} onClose={() => setModal(null)} />}
      {modal === "import" && (
        <ImportModal
          projectId={project.id}
          onClose={() => {
            setModal(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function App() {
  const match = /^\/duzenle\/([^/]+)/.exec(window.location.pathname);
  return match ? <Editor id={decodeURIComponent(match[1])} /> : <ProjectList />;
}

const root = document.getElementById("app")!;
root.replaceChildren();
render(<App />, root);
