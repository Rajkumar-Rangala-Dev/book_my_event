"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Field, Loading, LoadError, PageHeader } from "@/components/ui";
import { api, ApiError, mediaUrl } from "@/lib/api";
import { inr, minutesLabel } from "@/lib/format";
import { labelOf, loadMeta } from "@/lib/meta";
import type { Media, Meta, Package, Repertoire } from "@/lib/types";

function fetchAll() {
  return Promise.all([
    api<Package[]>("/artist/packages/"), api<Repertoire[]>("/artist/repertoire/"), api<Media[]>("/artist/media/"),
  ]);
}

export default function MusicPage() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [packages, setPackages] = useState<Package[] | null>(null);
  const [songs, setSongs] = useState<Repertoire[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const apply = useCallback(([p, r, m]: [Package[], Repertoire[], Media[]]) => {
    setPackages(p);
    setSongs(r);
    setMedia(m);
  }, []);
  const load = useCallback(() => fetchAll().then(apply), [apply]);
  const firstLoad = useCallback(
    () => Promise.all([fetchAll(), loadMeta()])
      .then(([all, m]) => { apply(all); setMeta(m); })
      .catch((e) => setError(e instanceof ApiError ? e.message : "Could not load your packages and media.")),
    [apply],
  );

  useEffect(() => {
    void firstLoad();
  }, [firstLoad]);
  const retry = () => {
    setError("");
    void firstLoad();
  };

  async function act(fn: () => Promise<unknown>, ok: string) {
    setError("");
    setMsg("");
    try {
      await fn();
      setMsg(ok);
      await load();
      return true;
    } catch (e) {
      if (e instanceof ApiError) setError(Object.values(e.fieldErrors())[0] || e.message);
      return false;
    }
  }

  if (!packages || !meta) return error ? <LoadError message={error} onRetry={retry} /> : <Loading />;

  return (
    <>
      <PageHeader eyebrow="Step 2 of 3" title="Packages, songs & media">Add what you offer and let customers hear you. You need at least one package and one media item before submitting for verification.</PageHeader>
      {msg && <Alert tone="success" className="mb-6">{msg}</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      <section className="mb-10">
        <h2 className="h3">Tracklist · Packages</h2>
        <ol className="mt-4 space-y-3">
          {packages.map((p, i) => (
            <li key={p.id} className="card flex flex-wrap items-center gap-4 p-4">
              <span className="font-mono text-sm text-ink">{String(i + 1).padStart(2, "0")}</span>
              <div className="flex-1">
                <p className="font-semibold">{p.name} {!p.is_active && <span className="badge ml-2">Paused</span>}</p>
                <p className="text-xs text-muted">{minutesLabel(p.duration_minutes)} · {p.event_types.length ? p.event_types.map((e) => labelOf(meta.event_types, e)).join(", ") : "All event types"}</p>
              </div>
              <span className="font-semibold text-ink">{inr(p.price)}</span>
              <button type="button" className="text-xs text-muted underline hover:text-ink" onClick={() => act(() => api(`/artist/packages/${p.id}/`, { method: "PATCH", body: { is_active: !p.is_active } }), p.is_active ? "Package paused." : "Package active.")}>{p.is_active ? "Pause" : "Activate"}</button>
              <button type="button" className="text-xs text-danger underline" onClick={() => act(() => api(`/artist/packages/${p.id}/`, { method: "DELETE" }), "Package removed.")}>Remove</button>
            </li>
          ))}
        </ol>
        <form
          className="card mt-4 grid gap-4 p-5 md:grid-cols-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const form = e.currentTarget;
            const ok = await act(() => api("/artist/packages/", { body: {
              name: f.get("name"), duration_minutes: Number(f.get("duration")), price: f.get("price"),
              inclusions: f.get("inclusions"), event_types: f.getAll("event_types"),
            } }), "Package added.");
            if (ok) form.reset();
          }}
        >
          <Field label="Package name" className="md:col-span-2"><input name="name" className="input" required maxLength={100} placeholder="e.g. Wedding ceremony" /></Field>
          <Field label="Duration (minutes)"><input name="duration" type="number" min={30} step={15} defaultValue={120} className="input" required /></Field>
          <Field label="Price (₹)"><input name="price" type="number" min={500} step={100} className="input" required /></Field>
          <Field label="What's included" className="md:col-span-4"><input name="inclusions" className="input" placeholder="e.g. 8 songs, keyboard accompaniment, own mic" /></Field>
          <fieldset className="md:col-span-4">
            <legend className="label">For these events (leave empty for all)</legend>
            <div className="flex flex-wrap gap-2">
              {meta.event_types.map((o) => (
                <label key={o.value} className="badge cursor-pointer has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white">
                  <input type="checkbox" name="event_types" value={o.value} className="sr-only" />{o.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="btn-primary md:col-span-4 md:w-fit">+ Add package</button>
        </form>
      </section>

      <section className="mb-10">
        <h2 className="h3">Setlist · Repertoire</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {songs.map((s) => (
            <span key={s.id} className="badge !text-ink">
              ♫ {labelOf(meta.song_types, s.song_type)}{s.title ? `: ${s.title}` : ""}
              <button type="button" aria-label="Remove song" className="ml-1 text-danger" onClick={() => act(() => api(`/artist/repertoire/${s.id}/`, { method: "DELETE" }), "Removed.")}>×</button>
            </span>
          ))}
        </div>
        <form className="card mt-4 grid gap-4 p-5 md:grid-cols-[1fr_2fr_1fr_auto] md:items-end" onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const form = e.currentTarget;
          if (await act(() => api("/artist/repertoire/", { body: { song_type: f.get("song_type"), title: f.get("title"), language: f.get("language") } }), "Song added.")) form.reset();
        }}>
          <Field label="Type"><select name="song_type" className="input">{meta.song_types.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
          <Field label="Song title (optional)"><input name="title" className="input" maxLength={150} /></Field>
          <Field label="Language"><select name="language" className="input">{meta.languages.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
          <button type="submit" className="btn-primary">+ Add</button>
        </form>
      </section>

      <section>
        <h2 className="h3">Listen &amp; watch · Media</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {media.map((m) => (
            <div key={m.id} className="card space-y-2 p-4">
              {m.kind === "image" && m.file && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaUrl(m.file)!} alt={m.caption} className="aspect-video w-full rounded-xl object-cover" />
              )}
              {m.kind === "audio" && m.file && <audio controls src={mediaUrl(m.file)!} className="w-full" />}
              {m.kind === "video" && m.file && <video controls preload="metadata" src={mediaUrl(m.file)!} className="aspect-video w-full rounded-xl bg-ink" />}
              {m.kind === "video_link" && <a href={m.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm text-ink underline">▶ {m.url}</a>}
              <div className="flex items-center justify-between text-xs text-muted">
                <span>{m.caption || m.kind.replace("_", " ")}</span>
                <button type="button" className="text-danger underline" onClick={() => act(() => api(`/artist/media/${m.id}/`, { method: "DELETE" }), "Removed.")}>Remove</button>
              </div>
            </div>
          ))}
        </div>
        <MediaForm onSubmit={(fd) => act(() => api("/artist/media/", { form: fd }), "Media added.")} />
      </section>
    </>
  );
}

function MediaForm({ onSubmit }: { onSubmit: (fd: FormData) => Promise<boolean> }) {
  const [kind, setKind] = useState<"video_link" | "video" | "image" | "audio">("video_link");
  return (
    <form className="card mt-4 grid gap-4 p-5 md:grid-cols-[180px_1fr_1fr_auto] md:items-end" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (await onSubmit(new FormData(form))) form.reset();
    }}>
      <Field label="Type">
        <select name="kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="video_link">Demo video link</option>
          <option value="video">Demo video upload</option>
          <option value="image">Photo</option>
          <option value="audio">Demo audio clip</option>
        </select>
      </Field>
      {kind === "video_link" ? (
        <Field label="YouTube / Vimeo / Instagram link"><input name="url" type="url" required className="input" /></Field>
      ) : (
        <Field label={kind === "image" ? "Photo (max 5 MB)" : kind === "video" ? "Video (mp4, webm, mov; max 60 MB)" : "Audio (mp3, m4a; max 10 MB)"}>
          <input name="file" type="file" required accept={kind === "image" ? ".jpg,.jpeg,.png,.webp" : kind === "video" ? ".mp4,.webm,.mov" : ".mp3,.m4a,.aac,.ogg,.wav"} className="input" />
        </Field>
      )}
      <Field label="Caption"><input name="caption" className="input" maxLength={150} /></Field>
      <button type="submit" className="btn-primary">+ Add</button>
    </form>
  );
}
