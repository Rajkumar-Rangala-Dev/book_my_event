"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { StaffRibbon } from "@/components/animation/StaffRibbon";
import { Logo } from "@/components/navigation/Logo";
import { Alert, Field } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { type PhoneForm, phoneSchema } from "@/lib/schemas";
import type { User } from "@/lib/types";

function safeNext(raw: string | null) {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/login") ? raw : null;
}

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { setSession, user } = useAuth();
  const { lang } = useLang();
  const isRegister = params.get("mode") === "register";
  const [role, setRole] = useState<"customer" | "artist">(params.get("role") === "artist" ? "artist" : "customer");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [error, setError] = useState("");
  const [devCode, setDevCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const next = safeNext(params.get("next"));
  const form = useForm<PhoneForm>({ resolver: zodResolver(phoneSchema), defaultValues: { phone: "", full_name: "" } });

  useEffect(() => {
    if (user) router.replace(user.role === "artist" ? "/artist" : next || "/");
  }, [user, next, router]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  async function sendCode(p: string) {
    setError("");
    const r = await api<{ phone: string; debug_code?: string }>("/auth/otp/request", { body: { phone: p }, auth: false });
    setPhone(r.phone);
    setDevCode(r.debug_code || "");
    setStep("code");
    setResendIn(45);
  }

  const onPhone = form.handleSubmit(async (v) => {
    try {
      setName(v.full_name || "");
      await sendCode(phoneSchema.parse(v).phone);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not send the code.");
    }
  });

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api<{ access: string; refresh: string; user: User }>("/auth/otp/verify", {
        body: { phone, code, role, full_name: name, preferred_language: lang }, auth: false,
      });
      setSession(r.access, r.refresh, r.user);
      if (r.user.role === "artist") router.replace(r.user.has_artist_profile ? "/artist" : "/artist/profile");
      else router.replace(next || "/artists");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify the code.");
    } finally {
      setBusy(false);
    }
  }

  const fe = form.formState.errors;

  return (
    <div className="grid min-h-[calc(100vh-72px)] lg:grid-cols-2">
      {/* Cinematic side panel */}
      <div className="on-dark relative hidden overflow-hidden bg-ink lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={role === "artist" ? "/images/artist-singer.webp" : "/images/event-choir.webp"} alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_top,#090909,rgb(9_9_9/0.3))]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[22%]">
          <StaffRibbon tone="light" height={260} amp={28} slope={-0.06} opacity={0.5} />
        </div>
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/60">{role === "artist" ? "For artists" : "For families and churches"}</p>
          <p className="display mt-4 max-w-md text-4xl">{role === "artist" ? "Your talent deserves a stage." : "Music you can trust for the day that matters."}</p>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-md">
          <div className="lg:hidden"><Logo /></div>
          <h1 className="h2 mt-8 lg:mt-0">{step === "code" ? "Enter your code" : isRegister ? "Create your account" : "Sign in"}</h1>
          <p className="mt-3 text-[15px] text-charcoal">{step === "code" ? <>We sent a 6-digit code to <b className="text-ink">{phone}</b>.</> : "We use your mobile number. No password needed."}</p>

          {step === "phone" && (
            <div className="mt-8 grid grid-cols-2 rounded-full border border-line p-1 text-sm" role="tablist" aria-label="Account type">
              {(["customer", "artist"] as const).map((r) => (
                <button key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setRole(r)}
                  className={`h-10 rounded-full font-medium transition ${role === r ? "bg-ink text-white" : "text-charcoal hover:text-ink"}`}>
                  {r === "customer" ? "I want to book" : "I am an artist"}
                </button>
              ))}
            </div>
          )}

          {error && <Alert tone="error" className="mt-6">{error}</Alert>}

          {step === "phone" ? (
            <form onSubmit={onPhone} noValidate className="mt-6 space-y-5">
              {isRegister && (
                <Field label="Full name" hint="Shown to artists on your bookings" error={fe.full_name?.message} htmlFor="full_name">
                  <input id="full_name" className="input" autoComplete="name" {...form.register("full_name")} />
                </Field>
              )}
              <Field label="Mobile number" error={fe.phone?.message} htmlFor="phone">
                <div className="flex">
                  <span className="flex h-[50px] items-center rounded-l-xl border border-r-0 border-line bg-paper px-4 text-[15px] text-charcoal">+91</span>
                  <input id="phone" className="input rounded-l-none" inputMode="numeric" autoComplete="tel-national" placeholder="98765 43210" maxLength={11} aria-invalid={!!fe.phone} {...form.register("phone")} />
                </div>
              </Field>
              <button type="submit" className="btn-primary w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Sending code</> : "Send code by SMS"}
              </button>
              {role === "artist" && <p className="text-[13px] text-muted">Next you will create your profile. It goes live only after our team verifies your ID, reference and audition.</p>}
              <p className="text-center text-sm text-charcoal">
                {isRegister
                  ? <>Already have an account? <a href={role === "artist" ? "/login?role=artist" : "/login"} className="link">Sign in</a></>
                  : <>New here? <a href={`/login?mode=register${role === "artist" ? "&role=artist" : ""}`} className="link">Create an account</a></>}
              </p>
            </form>
          ) : (
            <form onSubmit={verify} className="mt-8 space-y-5">
              {devCode && <Alert tone="warn">Development mode: your code is <b>{devCode}</b>.</Alert>}
              <Field label="6-digit code" htmlFor="code">
                <input id="code" autoFocus className="input text-center font-mono text-2xl tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}
                  value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              </Field>
              <button type="submit" className="btn-primary w-full" disabled={busy || code.length !== 6}>{busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Checking</> : "Continue"}</button>
              <div className="flex justify-between text-sm">
                <button type="button" className="inline-flex items-center gap-1.5 font-medium text-charcoal hover:text-ink" onClick={() => { setStep("phone"); setCode(""); }}><ArrowLeft className="h-4 w-4" aria-hidden />Change number</button>
                <button type="button" className="font-medium text-charcoal hover:text-ink disabled:text-muted" disabled={resendIn > 0} onClick={() => sendCode(phone).catch((e) => setError(e instanceof ApiError ? e.message : "Could not send the code."))}>
                  {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
