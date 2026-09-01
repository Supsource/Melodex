"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getAuthCallbackUrl } from "@/lib/auth-url";
import { postLoginPath } from "@/lib/auth/paths";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type AuthMode = "signin" | "signup";

function GoogleIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="currentColor">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function LoginForm({ showLocalDevHint = false }: { showLocalDevHint?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    setMessage(null);

    const supabase = createClient();
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: getAuthCallbackUrl(nextPath),
      },
    });

    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
    }
  }

  async function handleEmailAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const supabase = createClient();

    if (mode === "signup") {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: getAuthCallbackUrl(nextPath),
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      if (data.session) {
        if (nextPath.startsWith("/auth/desktop/complete")) {
          window.location.assign(nextPath);
          return;
        }
        router.push(nextPath);
        router.refresh();
        return;
      }

      setMessage("Check your email to confirm your account.");
      setLoading(false);
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    if (nextPath.startsWith("/auth/desktop/complete")) {
      window.location.assign(nextPath);
      return;
    }
    router.push(nextPath);
    router.refresh();
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-8 text-center">
        <Link
          href="/"
          className="font-serif text-2xl tracking-tight text-mdx-fg transition-opacity hover:opacity-80"
        >
          Melodex Studio
        </Link>
        <p className="mt-3 text-sm text-mdx-fg-muted">
          {mode === "signin"
            ? "Sign in to continue composing."
            : "Create your account and start composing."}
        </p>
      </div>

      <div className="rounded-2xl border border-mdx-border bg-mdx-bg-elevated/80 p-8 shadow-2xl backdrop-blur-sm">
        {showLocalDevHint ? (
          <p className="mb-5 rounded-lg border border-mdx-accent/25 bg-mdx-accent/10 px-3 py-2.5 text-xs leading-relaxed text-mdx-fg-muted">
            <span className="font-medium text-mdx-accent">Local dev:</span> add{" "}
            <code className="text-mdx-fg">http://localhost:3000/auth/callback</code>{" "}
            to Supabase → Authentication → URL Configuration → Redirect URLs.
            Without it, login redirects to production.
          </p>
        ) : null}
        <div className="mb-6 grid grid-cols-2 rounded-lg border border-mdx-border bg-mdx-bg-subtle p-1">
          {(["signin", "signup"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setError(null);
                setMessage(null);
              }}
              className={cn(
                "rounded-md px-3 py-2 text-sm font-medium transition-colors duration-[var(--mdx-duration-fast)]",
                mode === tab
                  ? "bg-mdx-bg text-mdx-fg shadow-sm"
                  : "text-mdx-fg-muted hover:text-mdx-fg"
              )}
            >
              {tab === "signin" ? "Sign in" : "Sign up"}
            </button>
          ))}
        </div>

        <Button
          type="button"
          variant="outline"
          className="h-11 w-full border-mdx-border-strong bg-mdx-bg text-mdx-fg hover:bg-mdx-bg-subtle"
          onClick={handleGoogleAuth}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <GoogleIcon />
          )}
          Continue with Google
        </Button>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-mdx-border" />
          <span className="text-xs uppercase tracking-widest text-mdx-fg-subtle">
            or
          </span>
          <div className="h-px flex-1 bg-mdx-border" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="text-sm font-medium text-mdx-fg">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-11 w-full rounded-md border border-mdx-border-strong bg-mdx-bg px-3 text-sm text-mdx-fg outline-none transition-colors placeholder:text-mdx-fg-subtle focus:border-mdx-accent focus:ring-1 focus:ring-mdx-accent"
              placeholder="you@example.com"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="password"
              className="text-sm font-medium text-mdx-fg"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete={
                mode === "signup" ? "new-password" : "current-password"
              }
              required
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-11 w-full rounded-md border border-mdx-border-strong bg-mdx-bg px-3 text-sm text-mdx-fg outline-none transition-colors placeholder:text-mdx-fg-subtle focus:border-mdx-accent focus:ring-1 focus:ring-mdx-accent"
              placeholder="••••••••"
            />
          </div>

          {error ? (
            <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {error}
            </p>
          ) : null}

          {message ? (
            <p className="rounded-md border border-mdx-accent/30 bg-mdx-accent/10 px-3 py-2 text-sm text-mdx-accent">
              {message}
            </p>
          ) : null}

          <Button
            type="submit"
            className="h-11 w-full bg-mdx-accent text-mdx-bg hover:bg-mdx-fg"
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "signin" ? (
              "Sign in"
            ) : (
              "Create account"
            )}
          </Button>
        </form>
      </div>

      <p className="mt-6 text-center text-xs text-mdx-fg-subtle">
        By continuing, you agree to our{" "}
        <Link href="/terms" className="text-mdx-fg-muted hover:text-mdx-fg">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="text-mdx-fg-muted hover:text-mdx-fg">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}
