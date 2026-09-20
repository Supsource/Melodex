"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { DawShell } from "@/daw/daw-shell";
import {
  bindProjectPersistence,
  browserStorage,
  clearWorkspace,
  loadWorkspace,
} from "@/lib/project-persist";
import type { PlaygroundGenerateResult } from "@/lib/playground-types";
import { studioDownloadUrl } from "@/lib/site-url";
import { createClient } from "@/lib/supabase/client";
import { isPlaybackDev } from "@/playback/diagnostics";
import { playgroundPlayer, type PlaygroundPlayerStatus } from "@/playback/player";
import { useProjectStore } from "@/store/project-store";
import type { MusicProject } from "../../../src/common/types";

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
  const project = useProjectStore((state) => state.project);
  const setProject = useProjectStore((state) => state.setProject);
  const setAiStatus = useProjectStore((state) => state.setAiStatus);
  const setAiError = useProjectStore((state) => state.setAiError);
  const setAiDraft = useProjectStore((state) => state.setAiDraft);
  const pushMessage = useProjectStore((state) => state.pushMessage);
  const reset = useProjectStore((state) => state.reset);
  const aiStatus = useProjectStore((state) => state.aiStatus);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [playerStatus, setPlayerStatus] = useState<PlaygroundPlayerStatus>(playgroundPlayer.getSnapshot());

  const downloadUrl = quota?.downloadUrl ?? studioDownloadUrl();
  const quotaLabel = `${quota?.generationsRemaining ?? "—"} gens · ${quota?.editsRemaining ?? "—"} edits`;

  useEffect(() => {
    void playgroundPlayer.prefetchBank();
    const offStatus = playgroundPlayer.onStatus(setPlayerStatus);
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
    return () => offStatus();
  }, []);

  useLayoutEffect(() => {
    const storage = browserStorage();
    if (!storage) return undefined;
    const snapshot = loadWorkspace(storage);
    if (snapshot) {
      useProjectStore.getState().hydrateWorkspace(snapshot);
    }
    return bindProjectPersistence(
      () => useProjectStore.getState(),
      (listener) => useProjectStore.subscribe(listener),
      storage
    );
  }, []);

  useEffect(() => {
    if (project) {
      playgroundPlayer.loadProject(project);
      return;
    }
    playgroundPlayer.stop();
  }, [project]);

  useEffect(() => {
    void fetch("/api/playground/quota")
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login?next=/");
          return;
        }
        if (!response.ok) return;
        setQuota(await response.json());
      })
      .catch(() => undefined);
  }, [router]);

  async function runTurn(prompt: string) {
    if (inFlight.current || !prompt.trim()) return;
    const mode = project ? "edit" : "generate";
    inFlight.current = true;
    setAiError(null);
    setAiStatus(mode === "edit" ? "editing" : "generating");
    pushMessage({ role: "user", content: prompt });
    try {
      const response = await fetch("/api/playground/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          project: mode === "edit" ? project : null,
          mode,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const payload = (await response.json()) as PlaygroundGenerateResult;
      if (response.status === 401) {
        router.replace("/login?next=/");
        return;
      }
      if (response.status === 402 && payload.ok === false && payload.error === "quota_exceeded") {
        setAiStatus("error");
        setAiError(payload.message);
        setQuota((current) => ({ ...current, downloadUrl: payload.downloadUrl }));
        return;
      }
      if (!response.ok || payload.ok !== true) {
        setAiStatus("error");
        setAiError(errorMessage(payload, mode === "edit" ? "Edit failed." : "Generation failed."));
        return;
      }
      playgroundPlayer.stop();
      setProject(payload.project);
      setQuota(payload.usage ?? payload.remaining);
      pushMessage({ role: "assistant", content: payload.explanation });
      setAiDraft(mode === "generate" ? "Make the drums punchier" : prompt);
      setAiStatus("idle");
    } catch {
      setAiStatus("error");
      setAiError("Network failure. Check your connection and try again.");
    } finally {
      inFlight.current = false;
    }
  }

  async function handleSignOut() {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // still leave the DAW
    }
    reset();
    playgroundPlayer.stop();
    router.replace("/login");
    router.refresh();
  }

  function handleMuteSoloChange(next: MusicProject) {
    playgroundPlayer.loadProject(next);
  }

  const playDisabled = !project || aiStatus === "generating" || aiStatus === "editing";

  return (
    <DawShell
      playerStatus={playerStatus}
      quotaLabel={quotaLabel}
      downloadUrl={downloadUrl}
      playDisabled={playDisabled}
      onPlay={() => {
        setAiError(null);
        void playgroundPlayer.play();
      }}
      onPause={() => playgroundPlayer.pause()}
      onStop={() => playgroundPlayer.stop()}
      onNewProject={() => {
        if (useProjectStore.getState().project) {
          const ok = window.confirm("Clear the current project? Unsaved browser work will be removed.");
          if (!ok) return;
        }
        const storage = browserStorage();
        if (storage) clearWorkspace(storage);
        playgroundPlayer.stop();
        reset();
      }}
      onSignOut={() => void handleSignOut()}
      onSend={(prompt) => void runTurn(prompt)}
      onMuteSoloChange={handleMuteSoloChange}
    />
  );
}
