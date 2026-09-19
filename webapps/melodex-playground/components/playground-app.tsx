"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";

import { EditDock } from "@/components/mini-daw/edit-dock";
import { Timeline } from "@/components/mini-daw/timeline";
import { Transport } from "@/components/mini-daw/transport";
import { formatDiagnostics, isPlaybackDev } from "@/playback/diagnostics";
import { pianoNoteProject } from "@/playback/minimal-project";
import type { PlaygroundGenerateResult } from "@/lib/playground-types";
import { studioDownloadUrl } from "@/lib/site-url";
import { playgroundPlayer, type PlaygroundPlayerStatus } from "@/playback/player";
import type { MusicProject } from "../../../src/common/types";
import { createClient } from "@/lib/supabase/client";

type Quota = {
  generationsRemaining?: number;
  editsRemaining?: number;
  downloadUrl?: string;
};

function errorMessage(payload: PlaygroundGenerateResult | { message?: string }, fallback: string): string {
  if ("message" in payload && typeof payload.message === "string" && payload.message.trim()) {
    return payload.message;
  }
  return fallback;
}

export function PlaygroundApp() {
  const router = useRouter();
  const inFlight = useRef(false);
  const [prompt, setPrompt] = useState("Create a chill lo-fi beat at 85 BPM with warm piano and bass");
  const [editPrompt, setEditPrompt] = useState("Make the drums punchier");
  const [project, setProject] = useState<MusicProject | null>(null);
  const [explanation, setExplanation] = useState<string | null>(null);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<"generate" | "edit" | false>(false);
  const [error, setError] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState<string | null>(null);
  const [playerStatus, setPlayerStatus] = useState<PlaygroundPlayerStatus>(playgroundPlayer.getSnapshot());
  const [positionSeconds, setPositionSeconds] = useState(0);

  const downloadUrl = quota?.downloadUrl ?? studioDownloadUrl();
  const isTestProject = Boolean(project?.metadata && project.metadata.test === "one-note");

  useEffect(() => {
    try {
      const supabase = createClient();
      void supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
        setSignedIn(Boolean(session?.user));
      });
      return () => data.subscription.unsubscribe();
    } catch {
      setSignedIn(false);
      return undefined;
    }
  }, []);

  useEffect(() => {
    const offStatus = playgroundPlayer.onStatus(setPlayerStatus);
    const offPosition = playgroundPlayer.onPosition(setPositionSeconds);
    if (isPlaybackDev()) {
      const debug = window as unknown as {
        __melodexPlayback?: () => PlaygroundPlayerStatus;
        __melodexPlay?: () => Promise<void>;
        __melodexPause?: () => void;
        __melodexStop?: () => void;
      };
      debug.__melodexPlayback = () => playgroundPlayer.getSnapshot();
      debug.__melodexPlay = () => playgroundPlayer.play();
      debug.__melodexPause = () => playgroundPlayer.pause();
      debug.__melodexStop = () => playgroundPlayer.stop();
    }
    return () => {
      offStatus();
      offPosition();
    };
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    void fetch("/api/playground/quota")
      .then(async (response) => {
        if (!response.ok) return;
        setQuota(await response.json());
      })
      .catch(() => undefined);
  }, [signedIn]);

  async function runTurn(mode: "generate" | "edit") {
    if (inFlight.current) {
      return;
    }
    setError(null);
    setLimitHit(null);
    if (signedIn === null) {
      return;
    }
    if (!signedIn) {
      router.push("/login?next=/");
      return;
    }
    const text = mode === "edit" ? editPrompt : prompt;
    if (!text.trim()) {
      setError(mode === "edit" ? "Enter an edit." : "Enter a music prompt.");
      return;
    }
    inFlight.current = true;
    setBusy(mode);
    try {
      const response = await fetch("/api/playground/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          project: mode === "edit" ? project : null,
          mode,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const payload = (await response.json()) as PlaygroundGenerateResult;
      if (response.status === 401) {
        router.push("/login?next=/");
        return;
      }
      if (response.status === 402 && payload.ok === false && payload.error === "quota_exceeded") {
        setLimitHit(payload.message);
        setQuota((current) => ({ ...current, downloadUrl: payload.downloadUrl }));
        return;
      }
      if (!response.ok || payload.ok !== true) {
        setError(errorMessage(payload, mode === "edit" ? "Edit failed." : "Generation failed."));
        return;
      }
      playgroundPlayer.stop();
      setProject(payload.project);
      setExplanation(payload.explanation);
      setQuota(payload.usage ?? payload.remaining);
      playgroundPlayer.loadProject(payload.project);
    } catch {
      setError("Network failure. Check your connection and try again.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function handlePlay() {
    setError(null);
    void playgroundPlayer.play();
  }

  function handlePlayTestNote() {
    setError(null);
    const test = pianoNoteProject();
    playgroundPlayer.loadProject(test);
    setProject(test);
    setExplanation(null);
    void playgroundPlayer.play();
  }

  const playing = playerStatus.state === "playing";
  const loadingAudio = playerStatus.state === "loading";
  const playDisabled = !project || busy !== false;

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-6xl flex-col px-3 py-3 pb-16">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] text-white/35">Melodex Playground</p>
          <h1 className="text-base font-medium text-white">Hear an editable idea in the browser</h1>
        </div>
        <div className="flex items-center gap-3 text-xs text-white/50">
          {signedIn ? (
            <span>
              {quota?.generationsRemaining ?? "—"} gens · {quota?.editsRemaining ?? "—"} edits
            </span>
          ) : (
            <Link className="text-cyan-300 hover:text-cyan-200" href="/login">
              Sign in
            </Link>
          )}
          <a className="hover:text-white" href={downloadUrl}>
            Get Studio
          </a>
        </div>
      </header>

      <div className="mt-3 flex items-end gap-2">
        <textarea
          className="min-h-14 flex-1 resize-none border border-white/10 bg-[#10131a] p-3 text-sm text-white outline-none focus:border-cyan-400/50"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Create a chill lo-fi beat at 85 BPM with warm piano and bass"
          disabled={busy !== false}
          aria-label="Music prompt"
        />
        <button
          type="button"
          className="inline-flex h-10 shrink-0 items-center gap-2 self-end bg-cyan-400 px-4 text-sm font-medium text-slate-950 hover:bg-cyan-300 disabled:opacity-40"
          onClick={() => void runTurn("generate")}
          disabled={busy !== false || signedIn === null}
        >
          {busy === "generate" ? <Loader2 className="size-4 animate-spin" /> : null}
          Generate
        </button>
      </div>

      {error ? <p className="mt-3 text-sm text-red-300">{error}</p> : null}
      {playerStatus.state === "error" && playerStatus.error ? (
        <p className="mt-3 text-sm text-red-300">{playerStatus.error}</p>
      ) : null}
      {limitHit ? (
        <div className="mt-3 border border-cyan-400/30 bg-cyan-400/10 p-3 text-sm text-cyan-50">
          <p>{limitHit}</p>
          <a className="mt-2 inline-flex text-cyan-200 underline-offset-4 hover:underline" href={downloadUrl}>
            Download Melodex Studio
          </a>
        </div>
      ) : null}

      {project ? (
        <section className="mt-3 overflow-hidden border border-white/10 bg-[#0b0e14]">
          <Transport
            bpm={project.bpm}
            musicalKey={project.key}
            playing={playing}
            loading={loadingAudio}
            positionSeconds={positionSeconds}
            durationSeconds={playerStatus.durationSeconds}
            playDisabled={playDisabled}
            onPlay={handlePlay}
            onPause={() => playgroundPlayer.pause()}
            onStop={() => playgroundPlayer.stop()}
          />
          {loadingAudio ? (
            <p className="border-b border-white/10 px-3 py-2 text-[11px] text-white/45">
              {playerStatus.message ?? "Loading instruments…"}
            </p>
          ) : null}
          {isPlaybackDev() ? (
            <p className="border-b border-white/10 px-3 py-1 font-mono text-[10px] text-white/35">
              {formatDiagnostics(playerStatus.diagnostics)}
            </p>
          ) : null}
          <Timeline project={project} positionSeconds={positionSeconds} />
          {isTestProject ? (
            <p className="border-t border-white/10 px-3 py-2 text-[11px] text-white/40">
              Test note: one piano MIDI event through the SoundFont. Generate a full idea to replace this.
            </p>
          ) : (
            <EditDock
              value={editPrompt}
              busy={busy === "edit"}
              disabled={busy !== false}
              onChange={setEditPrompt}
              onSubmit={() => void runTurn("edit")}
            />
          )}
        </section>
      ) : (
        <section className="mt-3 border border-white/10 bg-[#0b0e14]">
          <div className="flex h-10 items-center gap-2 px-2">
            <button
              type="button"
              className="flex size-7 items-center justify-center border border-white/15 bg-white/5 text-white hover:bg-white/10"
              onClick={handlePlayTestNote}
              aria-label="Play test note"
            >
              <Play className="size-3.5 fill-current" />
            </button>
            <span className="text-xs text-white/50">Play a test note to unlock browser audio</span>
          </div>
        </section>
      )}

      {explanation && project && !isTestProject ? (
        <p className="mt-3 text-xs leading-5 text-white/45">{explanation}</p>
      ) : null}
    </div>
  );
}
