"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { getAuthCallbackUrl } from "@/lib/auth-url";
import { postLoginPath } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    searchParams.get("error") === "auth_callback_failed"
      ? "Google sign-in failed. Please try again."
      : null
  );

  const nextPath = postLoginPath(searchParams);

  async function handleGoogleAuth() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: getAuthCallbackUrl(nextPath) },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  }

  async function handleEmailAuth(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    const supabase = createClient();

    if (mode === "signup") {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: getAuthCallbackUrl(nextPath) },
      });
      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }
      if (data.session) {
        router.push(nextPath);
        router.refresh();
        return;
      }
      setMessage("Check your email to confirm your account.");
      setLoading(false);
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }
    router.push(nextPath);
    router.refresh();
  }

  return (
    <div className="w-full max-w-sm border border-white/[0.08] bg-[#161618] p-6">
      <p className="text-[10px] uppercase tracking-[0.18em] text-white/40">Melodex Playground</p>
      <h1 className="mt-2 text-xl text-white">Sign in</h1>
      <p className="mt-1 text-[12px] text-white/50">Same Melodex Studio account. The DAW opens after login.</p>
      <button
        className="mt-5 h-9 w-full border border-white/15 bg-white/[0.03] text-[13px] text-white hover:bg-white/[0.06] disabled:opacity-40"
        type="button"
        disabled={loading}
        onClick={handleGoogleAuth}
      >
        Continue with Google
      </button>
      <form className="mt-4 space-y-2" onSubmit={handleEmailAuth}>
        <input
          className="h-9 w-full rounded-none border border-white/10 bg-black/30 px-3 text-[13px] text-white outline-none focus:border-[#4d9bff]/50"
          type="email"
          required
          placeholder="Email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <input
          className="h-9 w-full rounded-none border border-white/10 bg-black/30 px-3 text-[13px] text-white outline-none focus:border-[#4d9bff]/50"
          type="password"
          required
          minLength={6}
          placeholder="Password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <p className="text-[12px] text-red-300">{error}</p> : null}
        {message ? <p className="text-[12px] text-[#4d9bff]">{message}</p> : null}
        <button
          className="h-9 w-full bg-[#4d9bff] text-[13px] font-medium text-[#08101b] hover:bg-[#5fa8ff] disabled:opacity-40"
          type="submit"
          disabled={loading}
        >
          {mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>
      <button
        className="mt-3 text-[12px] text-white/50 hover:text-white"
        type="button"
        onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
      >
        {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
      </button>
    </div>
  );
}
