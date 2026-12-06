import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { CueEngine, type CueAction } from "../shared/cue";
import { sortItems, TYPE_LABELS } from "../shared/items";
import type { Popup, Project, Question } from "../shared/schema";
import { formatClock, formatTime } from "../shared/time";
import { createYouTubePlayer, PlayerState, type VideoPlayer } from "./yt";

interface Result {
  correct: boolean;
  firstTry: boolean;
}

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

/** İzleyici ekranı: oynatıcı solda, etkileşim paneli sağda; hiçbir öğe videonun üstüne binmez. */
export function InteractivePlayer({ project }: { project: Project }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<VideoPlayer | null>(null);
  const engine = useMemo(() => new CueEngine(project.items, project.settings), [project]);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(project.video.duration ?? 0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [active, setActive] = useState<CueAction | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const activeRef = useRef<CueAction | null>(null);
  activeRef.current = active;

  useEffect(() => {
    let disposed = false;
    const timer = setTimeout(() => {
      if (!disposed && !playerRef.current) setVideoError("Video yüklenemedi. İnternet bağlantınızı ve YouTube erişimini kontrol edin.");
    }, 20000);
    createYouTubePlayer(videoRef.current!, project.video.videoId, { controls: false }, {
      onState: (state) => {
        setPlaying(state === PlayerState.PLAYING);
        if (state === PlayerState.ENDED) setEnded(true);
        if (state === PlayerState.PLAYING) setEnded(false);
      },
      onError: (message) => setVideoError(message),
    })
      .then((player) => {
        if (disposed) return player.destroy();
        clearTimeout(timer);
        playerRef.current = player;
        setReady(true);
        if (player.duration()) setDuration(player.duration());
      })
      .catch((error: Error) => setVideoError(error.message));
    return () => {
      disposed = true;
      clearTimeout(timer);
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [project.video.videoId]);

  useEffect(() => {
    if (!ready) return;
    const handle = setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      const t = player.time();
      setTime(t);
      const d = player.duration();
      if (d) setDuration(d);
      if (activeRef.current) {
        // Soru açıkken video oynatılmaya çalışılırsa yeniden durdur.
        if (player.state() === PlayerState.PLAYING) player.pause();
        return;
      }
      const action = engine.update(t);
      if (action) {
        player.pause();
        if (action.seekTo !== null) player.seek(action.seekTo);
        setActive(action);
      }
    }, 150);
    return () => clearInterval(handle);
  }, [ready, engine]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const seek = (target: number) => {
    const player = playerRef.current;
    if (!player || activeRef.current) return;
    const limit = engine.seekLimit();
    let to = Math.max(0, Math.min(target, duration || target));
    if (to > limit) {
      to = limit;
      setNotice("Bu noktadaki soruyu cevaplamadan ileri geçilemez.");
    }
    player.seek(to);
    setTime(to);
  };

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player || activeRef.current) return;
    if (playing) player.pause();
    else player.play();
  };

  const toggleFullscreen = async () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (stage.requestFullscreen) {
      try {
        await stage.requestFullscreen();
        return;
      } catch {
        // iPhone gibi desteklemeyen tarayıcılarda sözde tam ekrana düş.
      }
    }
    setFullscreen((f) => !f);
  };

  const recordAnswer = (question: Question, correct: boolean) =>
    setResults((r) => ({ ...r, [question.id]: r[question.id] ? { ...r[question.id], correct } : { correct, firstTry: correct } }));

  const resume = () => {
    const current = activeRef.current;
    if (current?.kind === "question") engine.markAnswered(current.item.id);
    setActive(null);
    setNotice(null);
    playerRef.current?.play();
  };

  const rewatch = (question: Question) => {
    setActive(null);
    const player = playerRef.current;
    if (!player || question.retryFrom === null) return;
    player.seek(question.retryFrom);
    player.play();
  };

  const restart = () => {
    setEnded(false);
    playerRef.current?.seek(0);
    playerRef.current?.play();
  };

  const questions = engine.questions;
  const bookmarks = engine.bookmarks;
  const popups: Popup[] = active ? [] : engine.visiblePopups(time);
  const activeBookmark = engine.activeBookmark(time);
  const markers = sortItems(project.items);
  const answeredCount = Object.keys(results).length;
  const firstTryCorrect = Object.values(results).filter((r) => r.firstTry).length;

  return (
    <div class={`stage${fullscreen ? " is-fullscreen" : ""}`} ref={stageRef}>
      <div class="stage-main">
        <div class="video-frame">
          {/* Yazı oynatıcının arkasında kalır; oynatıcının önüne hiçbir şey konmaz. */}
          <p class="video-placeholder">Video yükleniyor…</p>
          <div class="video-host" ref={videoRef} />
        </div>
        {videoError && <div class="alert error" role="alert">{videoError}</div>}
        <div class="controls" aria-label="Video kontrolleri">
          <button type="button" class="control-button" onClick={togglePlay} disabled={!ready || !!active} aria-label={playing ? "Duraklat" : "Oynat"}>
            {playing ? "❚❚" : "▶"}
          </button>
          <span class="time-display">
            {formatClock(time)} / {formatClock(duration)}
          </span>
          <div
            class="progress"
            role="slider"
            tabIndex={0}
            aria-label="Videoda konum"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(time)}
            aria-valuetext={formatClock(time)}
            onClick={(event) => {
              const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
              seek(((event.clientX - rect.left) / rect.width) * duration);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") seek(time + 5);
              else if (event.key === "ArrowLeft") seek(time - 5);
              else if (event.key === "Home") seek(0);
              else return;
              event.preventDefault();
            }}
          >
            <div class="progress-fill" style={{ width: duration ? `${Math.min(100, (time / duration) * 100)}%` : "0%" }} />
            {duration > 0 &&
              markers.map((item) => (
                <span
                  key={item.id}
                  class={`progress-marker type-${item.type}${item.type === "question" && results[item.id] ? " is-done" : ""}`}
                  style={{ left: `${Math.min(100, (item.at / duration) * 100)}%` }}
                  title={`${formatTime(item.at)} · ${TYPE_LABELS[item.type]}`}
                />
              ))}
          </div>
          <label class="rate">
            <span class="sr-only">Oynatma hızı</span>
            <select
              value={String(rate)}
              onChange={(event) => {
                const value = Number((event.target as HTMLSelectElement).value);
                setRate(value);
                playerRef.current?.setRate(value);
              }}
            >
              {RATES.map((r) => (
                <option key={r} value={String(r)}>
                  {r}x
                </option>
              ))}
            </select>
          </label>
          <button type="button" class="control-button" onClick={toggleFullscreen} aria-label={fullscreen ? "Tam ekrandan çık" : "Tam ekran"}>
            {fullscreen ? "⤡" : "⤢"}
          </button>
        </div>
      </div>

      <aside class="panel" aria-live="polite">
        {notice && !active && <div class="alert warn">{notice}</div>}
        {active?.kind === "question" && (
          <QuestionCard
            key={active.item.id}
            question={active.item}
            onAnswer={(correct) => recordAnswer(active.item, correct)}
            onContinue={resume}
            onRewatch={() => rewatch(active.item)}
          />
        )}
        {active?.kind === "pause-popup" && <PopupCard popup={active.item} onContinue={resume} />}
        {!active && ended && (
          <section class="card end-card">
            <h2>Video bitti</h2>
            {questions.length > 0 ? (
              <p>
                {questions.length} sorudan {answeredCount} tanesini cevapladınız; {firstTryCorrect} tanesini ilk denemede doğru bildiniz.
              </p>
            ) : (
              <p>İzlediğiniz için teşekkürler.</p>
            )}
            <button type="button" class="primary" onClick={restart}>
              Baştan izle
            </button>
          </section>
        )}
        {!active && popups.map((popup) => <PopupCard key={popup.id} popup={popup} />)}
        {!active && bookmarks.length > 0 && (
          <nav class="card bookmarks" aria-label="Bölümler">
            <h2>Bölümler</h2>
            <ol>
              {bookmarks.map((b) => (
                <li key={b.id}>
                  <button type="button" class={`bookmark${activeBookmark?.id === b.id ? " is-active" : ""}`} onClick={() => seek(b.at)}>
                    <span class="bookmark-time">{formatTime(b.at)}</span>
                    <span>{b.title}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {!active && !ended && popups.length === 0 && bookmarks.length === 0 && (
          <p class="muted panel-hint">Video oynarken sorular ve bilgi kartları burada görünecek.</p>
        )}
      </aside>
    </div>
  );
}

function QuestionCard({
  question,
  onAnswer,
  onContinue,
  onRewatch,
}: {
  question: Question;
  onAnswer: (correct: boolean) => void;
  onContinue: () => void;
  onRewatch: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [outcome, setOutcome] = useState<boolean | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const multiple = question.kind === "multiple";

  useEffect(() => headingRef.current?.focus(), []);

  const toggle = (id: string) =>
    setSelected((current) => (multiple ? (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]) : [id]));

  const submit = () => {
    const correctIds = question.options.filter((o) => o.correct).map((o) => o.id).sort();
    const chosen = [...selected].sort();
    const correct = chosen.length === correctIds.length && chosen.every((id, i) => id === correctIds[i]);
    setOutcome(correct);
    onAnswer(correct);
  };

  const feedback = outcome === null ? "" : outcome ? question.feedbackCorrect : question.feedbackWrong;

  return (
    <section class="card question-card">
      <h2 tabIndex={-1} ref={headingRef}>
        Soru
      </h2>
      <p class="prompt">{question.prompt}</p>
      <fieldset disabled={outcome !== null}>
        <legend class="sr-only">Seçenekler</legend>
        {question.options.map((option) => {
          const chosen = selected.includes(option.id);
          const state = outcome === true && option.correct ? " is-correct" : outcome === false && chosen ? " is-wrong" : "";
          return (
            <label key={option.id} class={`option${chosen ? " is-chosen" : ""}${state}`}>
              <input type={multiple ? "checkbox" : "radio"} name={`soru-${question.id}`} checked={chosen} onChange={() => toggle(option.id)} />
              <span>{option.text}</span>
            </label>
          );
        })}
      </fieldset>
      {outcome === null ? (
        <>
          {multiple && <p class="muted">Birden fazla doğru cevap olabilir.</p>}
          <button type="button" class="primary" disabled={!selected.length} onClick={submit}>
            Cevapla
          </button>
        </>
      ) : (
        <div class={`feedback ${outcome ? "ok" : "bad"}`} role="status">
          <strong>{outcome ? "Doğru!" : "Yanlış."}</strong>
          {feedback && <p>{feedback}</p>}
          <div class="actions">
            {!outcome && (
              <button
                type="button"
                onClick={() => {
                  setSelected([]);
                  setOutcome(null);
                }}
              >
                Tekrar dene
              </button>
            )}
            {!outcome && question.retryFrom !== null && (
              <button type="button" onClick={onRewatch}>
                İlgili kısmı tekrar izle ({formatTime(question.retryFrom)})
              </button>
            )}
            <button type="button" class="primary" onClick={onContinue}>
              Devam et
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function PopupCard({ popup, onContinue }: { popup: Popup; onContinue?: () => void }) {
  return (
    <section class="card popup-card">
      {popup.title && <h2>{popup.title}</h2>}
      <p>{popup.body}</p>
      {popup.link && (
        <p>
          <a href={popup.link} target="_blank" rel="noopener noreferrer">
            Bağlantıyı aç ↗
          </a>
        </p>
      )}
      {onContinue && (
        <button type="button" class="primary" onClick={onContinue}>
          Devam et
        </button>
      )}
    </section>
  );
}
