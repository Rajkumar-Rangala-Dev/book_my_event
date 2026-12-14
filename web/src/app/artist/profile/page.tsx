"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MapPicker } from "@/components/Map";
import { Alert, Field, Loading, LoadError, PageHeader } from "@/components/ui";
import { api, ApiError, mediaUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fallbackPhoto } from "@/lib/catalog";
import { useMeta } from "@/lib/meta";
import type { MyProfile } from "@/lib/types";
import { useMyProfile } from "@/lib/useProfile";

type Form = {
  stage_name: string; category: string; tagline: string; bio: string; languages: string[]; event_types: string[];
  group_size: number; home_church: string; years_experience: number; equipment_provided: string; base_city: string;
  biggest_event: string; biggest_audience: string; performed_with: string; achievements: string;
  base_district: string; base_lat: number; base_lng: number; serves_all_districts: boolean; districts_served: number[];
  accepts_out_of_state: boolean; buffer_minutes: number; max_bookings_per_day: number; is_listed: boolean;
};

const EMPTY: Form = {
  stage_name: "", category: "solo_singer", tagline: "", bio: "", languages: ["te"], event_types: ["church_wedding"],
  group_size: 1, home_church: "", years_experience: 0, equipment_provided: "", base_city: "", base_district: "",
  biggest_event: "", biggest_audience: "", performed_with: "", achievements: "",
  base_lat: 17.385, base_lng: 78.4867, serves_all_districts: true, districts_served: [], accepts_out_of_state: false,
  buffer_minutes: 60, max_bookings_per_day: 3, is_listed: true,
};

function fromProfile(p: MyProfile): Form {
  return {
    stage_name: p.stage_name, category: p.category, tagline: p.tagline, bio: p.bio, languages: p.languages,
    event_types: p.event_types, group_size: p.group_size, home_church: p.home_church, years_experience: p.years_experience,
    equipment_provided: p.equipment_provided, base_city: p.base_city, base_district: String(p.base_district),
    biggest_event: p.biggest_event, biggest_audience: p.biggest_audience ? String(p.biggest_audience) : "", performed_with: p.performed_with, achievements: p.achievements,
    base_lat: Number(p.base_lat), base_lng: Number(p.base_lng), serves_all_districts: p.serves_all_districts,
    districts_served: p.districts_served, accepts_out_of_state: p.accepts_out_of_state, buffer_minutes: p.buffer_minutes,
    max_bookings_per_day: p.max_bookings_per_day, is_listed: p.is_listed,
  };
}

function Toggle({ values, options, onChange }: { values: string[]; options: { value: string; label: string }[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <button key={o.value} type="button" aria-pressed={on} onClick={() => onChange(on ? values.filter((v) => v !== o.value) : [...values, o.value])}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${on ? "border-ink bg-ink text-white" : "border-line text-muted hover:border-ink"}`}>
            {on ? "" : ""}{o.label}
          </button>
        );
      })}
    </div>
  );
}

export default function ArtistProfilePage() {
  const { profile, missing, loading, error: loadError, reload, setProfile } = useMyProfile();
  const { user, reload: reloadUser } = useAuth();
  const meta = useMeta();
  const router = useRouter();
  const [form, setForm] = useState<Form>({ ...EMPTY, stage_name: user?.full_name ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Fill the form once when the saved profile first arrives (React's "adjust state on prop change" pattern).
  const [syncedId, setSyncedId] = useState<number | null>(null);
  if (profile && profile.id !== syncedId) {
    setSyncedId(profile.id);
    setForm(fromProfile(profile));
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    setMsg("");
    try {
      const body = { ...form, biggest_audience: form.biggest_audience ? Number(form.biggest_audience) : null, base_district: Number(form.base_district), base_lat: form.base_lat.toFixed(6), base_lng: form.base_lng.toFixed(6) };
      const p = await api<MyProfile>("/artist/profile", { method: missing ? "POST" : "PATCH", body });
      setProfile(p);
      if (missing) {
        await reloadUser();
        router.push("/artist/music");
        return;
      }
      setMsg("Profile saved.");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrors(err.fieldErrors());
      }
    } finally {
      setBusy(false);
    }
  }

  async function uploadPhoto(file: File) {
    const fd = new FormData();
    fd.append("photo", file);
    try {
      setProfile(await api<MyProfile>("/artist/profile", { method: "PATCH", form: fd }));
      setMsg("Photo updated.");
    } catch (err) {
      setError(err instanceof ApiError ? Object.values(err.fieldErrors())[0] || err.message : "Upload failed.");
    }
  }

  // Never show an empty form when the saved profile failed to load: saving it would overwrite real data.
  if (loadError && !profile) return <LoadError message={loadError} onRetry={reload} />;
  if (loading || !meta) return <Loading />;

  return (
    <>
      <PageHeader eyebrow={missing ? "Step 1 of 3" : "Profile"} title={missing ? "Create your artist profile" : "Your profile"}>
        Only you can create your profile. It goes live after our team verifies you.
      </PageHeader>
      {msg && <Alert tone="success" className="mb-6">{msg}</Alert>}
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      {profile && (
        <div className="card mb-6 flex flex-wrap items-center gap-6 p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(profile.photo) || fallbackPhoto(profile.category)} alt="Your profile photo" className="h-24 w-24 rounded-full object-cover" />
          <label className="btn-secondary cursor-pointer">
            Upload photo
            <input type="file" accept=".jpg,.jpeg,.png,.webp" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0])} />
          </label>
          <p className="text-xs text-muted">A clear photo of you or your group. JPG, PNG or WEBP, up to 5 MB.</p>
        </div>
      )}

      <form onSubmit={save} className="space-y-6">
        <section className="card grid gap-5 p-6 md:grid-cols-2">
          <Field label="Stage name" error={errors.stage_name}><input className="input" required maxLength={120} value={form.stage_name} onChange={(e) => set("stage_name", e.target.value)} /></Field>
          <Field label="Category" error={errors.category}>
            <select className="input" value={form.category} onChange={(e) => set("category", e.target.value)}>
              {meta.categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </Field>
          <Field label="Tagline" className="md:col-span-2" error={errors.tagline}><input className="input" maxLength={160} value={form.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="e.g. Soulful Telugu hymns for your wedding day" /></Field>
          <Field label="About you" className="md:col-span-2" error={errors.bio}><textarea className="input min-h-32" value={form.bio} onChange={(e) => set("bio", e.target.value)} /></Field>
          <Field label="Group size" error={errors.group_size}><input type="number" min={1} max={100} className="input" value={form.group_size} onChange={(e) => set("group_size", Number(e.target.value))} /></Field>
          <Field label="Years of ministry / performance"><input type="number" min={0} max={80} className="input" value={form.years_experience} onChange={(e) => set("years_experience", Number(e.target.value))} /></Field>
          <Field label="Home church (optional)"><input className="input" maxLength={150} value={form.home_church} onChange={(e) => set("home_church", e.target.value)} /></Field>
          <Field label="Equipment you bring"><input className="input" value={form.equipment_provided} onChange={(e) => set("equipment_provided", e.target.value)} placeholder="e.g. Keyboard, 2 mics, small PA" /></Field>
          <h2 className="h3 pt-4 md:col-span-2">Career highlights</h2>
          <p className="-mt-3 text-sm text-muted md:col-span-2">Shown on your profile. Our team checks these during verification.</p>
          <Field label="Biggest event or concert" error={errors.biggest_event}><input className="input" maxLength={200} value={form.biggest_event} onChange={(e) => set("biggest_event", e.target.value)} placeholder="e.g. Christmas Convention 2025, LB Stadium" /></Field>
          <Field label="Approximate audience" error={errors.biggest_audience}><input className="input" inputMode="numeric" value={form.biggest_audience} onChange={(e) => set("biggest_audience", e.target.value.replace(/\D/g, ""))} placeholder="e.g. 10000" /></Field>
          <Field label="Performed with" className="md:col-span-2" error={errors.performed_with}><textarea className="input min-h-20" value={form.performed_with} onChange={(e) => set("performed_with", e.target.value)} placeholder="Artists, choirs, churches or ministries" /></Field>
          <Field label="Achievements (one per line)" className="md:col-span-2" error={errors.achievements}><textarea className="input min-h-24" value={form.achievements} onChange={(e) => set("achievements", e.target.value)} placeholder={"Albums, awards, music grades, tours"} /></Field>
          <div className="md:col-span-2"><span className="label">Languages</span><Toggle values={form.languages} options={meta.languages} onChange={(v) => set("languages", v)} />{errors.languages && <p className="mt-1 text-xs text-danger">{errors.languages}</p>}</div>
          <div className="md:col-span-2"><span className="label">Events you perform at</span><Toggle values={form.event_types} options={meta.event_types} onChange={(v) => set("event_types", v)} />{errors.event_types && <p className="mt-1 text-xs text-danger">{errors.event_types}</p>}</div>
        </section>

        <section className="card grid gap-5 p-6 md:grid-cols-2">
          <h2 className="h3 md:col-span-2">Base location &amp; travel</h2>
          <p className="text-sm text-muted md:col-span-2">Travel charges are calculated per km from this point to each venue. The per-km rate is set by our team.</p>
          <Field label="Base city / town" error={errors.base_city}><input className="input" required maxLength={80} value={form.base_city} onChange={(e) => set("base_city", e.target.value)} /></Field>
          <Field label="Base district" error={errors.base_district}>
            <select className="input" required value={form.base_district} onChange={(e) => {
              const d = meta.districts.find((x) => String(x.id) === e.target.value);
              setForm((f) => ({ ...f, base_district: e.target.value, ...(d ? { base_lat: d.lat, base_lng: d.lng } : {}) }));
            }}>
              <option value="">Choose…</option>
              {(["AP", "TS"] as const).map((s) => (
                <optgroup key={s} label={s === "AP" ? "Andhra Pradesh" : "Telangana"}>
                  {meta.districts.filter((d) => d.state === s).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <div className="md:col-span-2">
            <span className="label">Pin your base location</span>
            <MapPicker lat={form.base_lat} lng={form.base_lng} onChange={(lat, lng) => setForm((f) => ({ ...f, base_lat: lat, base_lng: lng }))} />
            {errors.base_lat && <p className="mt-1 text-xs text-danger">{errors.base_lat}</p>}
          </div>
          <label className="flex items-center gap-3 text-sm md:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-ink" checked={form.serves_all_districts} onChange={(e) => set("serves_all_districts", e.target.checked)} />
            I travel to every district in Andhra Pradesh and Telangana
          </label>
          {!form.serves_all_districts && (
            <div className="md:col-span-2">
              <span className="label">Districts you serve</span>
              <Toggle values={form.districts_served.map(String)} options={meta.districts.map((d) => ({ value: String(d.id), label: d.name }))} onChange={(v) => set("districts_served", v.map(Number))} />
            </div>
          )}
          <label className="flex items-center gap-3 text-sm md:col-span-2">
            <input type="checkbox" className="h-5 w-5 accent-ink" checked={form.accepts_out_of_state} onChange={(e) => set("accepts_out_of_state", e.target.checked)} />
            Send me verified requests from other states
          </label>
          <Field label="Gap before and after each booking (minutes)" hint="Travel time is added on top automatically">
            <input type="number" min={0} max={600} step={15} className="input" value={form.buffer_minutes} onChange={(e) => set("buffer_minutes", Number(e.target.value))} />
          </Field>
          <Field label="Maximum bookings per day"><input type="number" min={1} max={10} className="input" value={form.max_bookings_per_day} onChange={(e) => set("max_bookings_per_day", Number(e.target.value))} /></Field>
          {!missing && (
            <label className="flex items-center gap-3 text-sm md:col-span-2">
              <input type="checkbox" className="h-5 w-5 accent-ink" checked={form.is_listed} onChange={(e) => set("is_listed", e.target.checked)} />
              Show my profile to customers (untick to pause new bookings)
            </label>
          )}
        </section>
        <button type="submit" className="btn-primary !px-8 !py-3" disabled={busy}>{busy ? "Saving…" : missing ? "Create profile →" : "Save profile"}</button>
      </form>
    </>
  );
}
