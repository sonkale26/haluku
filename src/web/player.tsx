import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Project } from "../shared/schema";
import { api } from "./api";
import { InteractivePlayer } from "./player-view";
import { ErrorBox } from "./ui";

function PlayerPage() {
  const id = decodeURIComponent(window.location.pathname.split("/")[2] ?? "");
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api
      .read(id)
      .then((bundle) => {
        setProject(bundle.project);
        document.title = `${bundle.project.title} · haluku`;
      })
      .catch(setError);
  }, [id]);

  return (
    <div class="page player-page">
      <header class="topbar">
        <a href={`/duzenle/${encodeURIComponent(id)}`} class="back">
          ← Editöre dön
        </a>
        <h1>{project?.title ?? "Önizleme"}</h1>
        <span class="muted">İzleyici önizlemesi</span>
      </header>
      <ErrorBox error={error} />
      {project && <InteractivePlayer project={project} />}
      {!project && !error && <p class="muted">Yükleniyor…</p>}
    </div>
  );
}

const root = document.getElementById("app")!;
root.replaceChildren();
render(<PlayerPage />, root);
