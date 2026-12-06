import { promises as fs } from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  checkItem,
  describeIssues,
  itemFromInput,
  ItemInputSchema,
  newId,
  ProjectSchema,
  SCHEMA_VERSION,
  slugify,
  sortItems,
  SuggestionsFileSchema,
  type Item,
  type Project,
  type Suggestion,
} from "../shared/schema";

const PROJECT_FILE = "proje.json";
const SUGGESTIONS_FILE = "oneriler.json";
const TEXT_FILE = "metin.txt";
const TRASH_DIR = "_silinenler";

export class StoreError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: string[] = [],
  ) {
    super(message);
  }
}

export interface ProjectSummary {
  id: string;
  title: string;
  videoId: string;
  duration: number | null;
  counts: { question: number; popup: number; bookmark: number };
  suggestions: number;
  hasText: boolean;
  updatedAt: string;
}

export interface ProjectBundle {
  project: Project;
  suggestions: Suggestion[];
  text: string;
}

export interface StoreChange {
  projectId: string;
  what: "created" | "project" | "suggestions" | "text" | "deleted";
}

export interface SuggestionMeta {
  source: Suggestion["source"];
  estimatedPosition?: boolean;
  note?: string;
}

export interface AddSuggestionsResult {
  added: Suggestion[];
  errors: string[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Önce geçici dosyaya yazar, sonra yeniden adlandırır; OneDrive/antivirüs kilitlerine karşı birkaç kez dener. */
async function writeFileAtomic(file: string, data: string): Promise<void> {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, data, "utf8");
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt >= 6 || !["EPERM", "EBUSY", "EACCES"].includes(code)) {
        await fs.rm(tmp, { force: true });
        throw error;
      }
      await sleep(60 * (attempt + 1));
    }
  }
}

async function readText(file: string): Promise<string | null> {
  try {
    return (await fs.readFile(file, "utf8")).replace(/^﻿/, "");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const now = () => new Date().toISOString();

/** Projeleri veri klasöründe düz JSON dosyaları olarak saklar: <klasör>/<proje>/proje.json, oneriler.json, metin.txt */
export class ProjectStore extends EventEmitter {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(readonly dataDir: string) {
    super();
    this.setMaxListeners(100);
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
  }

  private dir(id: string): string {
    if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(id)) throw new StoreError("Geçersiz proje kimliği", 400);
    return path.join(this.dataDir, id);
  }

  /** Aynı projeye yapılan yazmaları sıraya koyar. */
  private exclusive<T>(id: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    const run = previous.then(task, task);
    this.locks.set(
      id,
      run.catch(() => undefined),
    );
    return run;
  }

  private changed(projectId: string, what: StoreChange["what"]): void {
    this.emit("change", { projectId, what } satisfies StoreChange);
  }

  async list(): Promise<ProjectSummary[]> {
    const entries = await fs.readdir(this.dataDir, { withFileTypes: true });
    const summaries: ProjectSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
      try {
        const { project, suggestions, text } = await this.read(entry.name);
        const count = (type: Item["type"]) => project.items.filter((i) => i.type === type).length;
        summaries.push({
          id: project.id,
          title: project.title,
          videoId: project.video.videoId,
          duration: project.video.duration,
          counts: { question: count("question"), popup: count("popup"), bookmark: count("bookmark") },
          suggestions: suggestions.length,
          hasText: text.trim().length > 0,
          updatedAt: project.updatedAt,
        });
      } catch {
        // Bozuk ya da bu uygulamaya ait olmayan klasörleri atla.
      }
    }
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async create(input: { videoId: string; title: string }): Promise<Project> {
    const title = input.title.trim() || `YouTube videosu ${input.videoId}`;
    const base = slugify(title);
    let id = base;
    for (let n = 2; ; n++) {
      try {
        await fs.mkdir(this.dir(id));
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        id = `${base.slice(0, 55)}-${n}`;
      }
    }
    const stamp = now();
    const project = ProjectSchema.parse({
      schemaVersion: SCHEMA_VERSION,
      id,
      title,
      video: { provider: "youtube", videoId: input.videoId, duration: null },
      settings: { preventSkippingRequired: true },
      items: [],
      revision: 0,
      createdAt: stamp,
      updatedAt: stamp,
    });
    await writeFileAtomic(path.join(this.dir(id), PROJECT_FILE), JSON.stringify(project, null, 2));
    await this.writeSuggestions(id, []);
    this.changed(id, "created");
    return project;
  }

  async readProject(id: string): Promise<Project> {
    const raw = await readText(path.join(this.dir(id), PROJECT_FILE));
    if (raw === null) throw new StoreError("Proje bulunamadı", 404);
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new StoreError(`${id}/${PROJECT_FILE} dosyası bozuk (geçerli JSON değil)`, 500);
    }
    const parsed = ProjectSchema.safeParse(data);
    if (!parsed.success) throw new StoreError(`${id}/${PROJECT_FILE} dosyası geçersiz`, 500, describeIssues(parsed.error));
    return parsed.data;
  }

  async readSuggestions(id: string): Promise<Suggestion[]> {
    const raw = await readText(path.join(this.dir(id), SUGGESTIONS_FILE));
    if (raw === null) return [];
    try {
      return SuggestionsFileSchema.parse(JSON.parse(raw)).suggestions;
    } catch {
      throw new StoreError(`${id}/${SUGGESTIONS_FILE} dosyası bozuk`, 500);
    }
  }

  async readProjectText(id: string): Promise<string> {
    return (await readText(path.join(this.dir(id), TEXT_FILE))) ?? "";
  }

  async read(id: string): Promise<ProjectBundle> {
    const project = await this.readProject(id);
    const [suggestions, text] = await Promise.all([this.readSuggestions(id), this.readProjectText(id)]);
    return { project, suggestions, text };
  }

  private async writeProject(project: Project): Promise<void> {
    await writeFileAtomic(path.join(this.dir(project.id), PROJECT_FILE), JSON.stringify(project, null, 2));
  }

  private async writeSuggestions(id: string, suggestions: Suggestion[]): Promise<void> {
    const file = { schemaVersion: SCHEMA_VERSION, suggestions };
    await writeFileAtomic(path.join(this.dir(id), SUGGESTIONS_FILE), JSON.stringify(file, null, 2));
  }

  private validateItems(items: unknown[], duration: number | null): Item[] {
    const valid: Item[] = [];
    const errors: string[] = [];
    items.forEach((candidate, index) => {
      const result = checkItem(candidate, duration);
      if (result.ok) valid.push(result.item);
      else errors.push(...result.errors.map((e) => `${index + 1}. öğe — ${e}`));
    });
    if (errors.length) throw new StoreError("Bazı öğeler geçersiz", 400, errors);
    return valid;
  }

  /** Editörden gelen projeyi kaydeder. baseRevision diskteki sürümle aynı değilse 409 döner. */
  save(id: string, candidate: unknown, baseRevision: number): Promise<Project> {
    return this.exclusive(id, async () => {
      const current = await this.readProject(id);
      if (current.revision !== baseRevision) {
        throw new StoreError("Proje bu arada başka bir yerden değişti. Sayfa yeniden yüklenecek.", 409);
      }
      const parsed = ProjectSchema.safeParse({
        ...(candidate as object),
        schemaVersion: SCHEMA_VERSION,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: now(),
        revision: current.revision + 1,
      });
      if (!parsed.success) throw new StoreError("Proje kaydedilemedi", 400, describeIssues(parsed.error));
      const next = parsed.data;
      next.items = sortItems(this.validateItems(next.items, next.video.duration));
      if (next.video.videoId !== current.video.videoId) throw new StoreError("Projenin videosu değiştirilemez", 400);
      await this.writeProject(next);
      this.changed(id, "project");
      return next;
    });
  }

  setText(id: string, text: string): Promise<void> {
    return this.exclusive(id, async () => {
      await this.readProject(id);
      await writeFileAtomic(path.join(this.dir(id), TEXT_FILE), text);
      this.changed(id, "text");
    });
  }

  private uniqueId(item: Item, taken: Set<string>): Item {
    let candidate = item;
    while (taken.has(candidate.id)) candidate = { ...candidate, id: newId(candidate.id.split("_")[0] || "o") } as Item;
    taken.add(candidate.id);
    return candidate;
  }

  /** Claude'dan ya da içe aktarmadan gelen kimliksiz önerileri doğrulayıp onay listesine ekler. */
  addSuggestions(id: string, rawItems: unknown[], meta: SuggestionMeta): Promise<AddSuggestionsResult> {
    return this.exclusive(id, async () => {
      const project = await this.readProject(id);
      const suggestions = await this.readSuggestions(id);
      const taken = new Set([...project.items.map((i) => i.id), ...suggestions.map((s) => s.item.id)]);
      const added: Suggestion[] = [];
      const errors: string[] = [];
      rawItems.forEach((raw, index) => {
        const input = ItemInputSchema.safeParse(raw);
        if (!input.success) {
          errors.push(...describeIssues(input.error).map((e) => `${index + 1}. öneri — ${e}`));
          return;
        }
        const result = checkItem(itemFromInput(input.data), project.video.duration);
        if (!result.ok) {
          errors.push(...result.errors.map((e) => `${index + 1}. öneri — ${e}`));
          return;
        }
        added.push({
          item: this.uniqueId(result.item, taken),
          source: meta.source,
          estimatedPosition: meta.estimatedPosition ?? false,
          note: (meta.note ?? "").slice(0, 500),
          createdAt: now(),
        });
      });
      if (!added.length) throw new StoreError("Hiçbir öneri eklenemedi", 400, errors);
      await this.writeSuggestions(id, [...suggestions, ...added].sort((a, b) => a.item.at - b.item.at));
      this.changed(id, "suggestions");
      return { added, errors };
    });
  }

  /** Onay bekleyen bir önerinin içeriğini değiştirir (kimliği korunur). */
  updateSuggestion(id: string, suggestionId: string, raw: unknown): Promise<Suggestion> {
    return this.exclusive(id, async () => {
      const project = await this.readProject(id);
      const suggestions = await this.readSuggestions(id);
      const index = suggestions.findIndex((s) => s.item.id === suggestionId);
      if (index < 0) throw new StoreError(`Öneri bulunamadı: ${suggestionId}`, 404);
      const input = ItemInputSchema.safeParse(raw);
      if (!input.success) throw new StoreError("Öneri geçersiz", 400, describeIssues(input.error));
      const result = checkItem(itemFromInput(input.data, suggestionId), project.video.duration);
      if (!result.ok) throw new StoreError("Öneri geçersiz", 400, result.errors);
      const updated: Suggestion = { ...suggestions[index], item: result.item, createdAt: now() };
      suggestions[index] = updated;
      await this.writeSuggestions(id, suggestions);
      this.changed(id, "suggestions");
      return updated;
    });
  }

  /** Öneriyi siler; suggestionId "hepsi" ise tüm önerileri siler. Silinen sayısını döner. */
  removeSuggestion(id: string, suggestionId: string): Promise<number> {
    return this.exclusive(id, async () => {
      await this.readProject(id);
      const suggestions = await this.readSuggestions(id);
      const remaining = suggestionId === "hepsi" ? [] : suggestions.filter((s) => s.item.id !== suggestionId);
      const removed = suggestions.length - remaining.length;
      if (!removed && suggestionId !== "hepsi") throw new StoreError(`Öneri bulunamadı: ${suggestionId}`, 404);
      await this.writeSuggestions(id, remaining);
      this.changed(id, "suggestions");
      return removed;
    });
  }

  /** Öneriyi (isteğe bağlı olarak düzenlenmiş hâliyle) projeye ekler ve öneri listesinden çıkarır. */
  approveSuggestion(id: string, suggestionId: string, edited?: unknown): Promise<Project> {
    return this.approve(id, (suggestions) => {
      const suggestion = suggestions.find((s) => s.item.id === suggestionId);
      if (!suggestion) throw new StoreError(`Öneri bulunamadı: ${suggestionId}`, 404);
      return [{ id: suggestionId, item: edited === undefined ? suggestion.item : edited }];
    });
  }

  approveAll(id: string): Promise<Project> {
    return this.approve(id, (suggestions) => suggestions.map((s) => ({ id: s.item.id, item: s.item })));
  }

  private approve(id: string, pick: (s: Suggestion[]) => { id: string; item: unknown }[]): Promise<Project> {
    return this.exclusive(id, async () => {
      const project = await this.readProject(id);
      const suggestions = await this.readSuggestions(id);
      const chosen = pick(suggestions);
      if (!chosen.length) throw new StoreError("Onaylanacak öneri yok", 400);
      const taken = new Set(project.items.map((i) => i.id));
      const items = this.validateItems(
        chosen.map((c) => c.item),
        project.video.duration,
      ).map((item) => this.uniqueId(item, taken));
      const next: Project = {
        ...project,
        items: sortItems([...project.items, ...items]),
        revision: project.revision + 1,
        updatedAt: now(),
      };
      await this.writeProject(next);
      const approvedIds = new Set(chosen.map((c) => c.id));
      await this.writeSuggestions(
        id,
        suggestions.filter((s) => !approvedIds.has(s.item.id)),
      );
      this.changed(id, "project");
      this.changed(id, "suggestions");
      return next;
    });
  }

  /** Projeyi silmez; veri klasöründeki _silinenler klasörüne taşır. */
  remove(id: string): Promise<void> {
    return this.exclusive(id, async () => {
      await this.readProject(id);
      const trash = path.join(this.dataDir, TRASH_DIR);
      await fs.mkdir(trash, { recursive: true });
      const stamp = now().replace(/[:.]/g, "-");
      await fs.rename(this.dir(id), path.join(trash, `${id}-${stamp}`));
      this.changed(id, "deleted");
    });
  }
}
