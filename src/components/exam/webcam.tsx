"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Camera, CameraOff, PlayCircle, X } from "lucide-react";
import { reportCamera, saveWebcamShot, startMockTest } from "@/app/student/exams/actions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";

type CameraState = "starting" | "on" | "off" | "unsupported";

// About one photo a minute, at slightly uneven times so it can't be timed around.
const SHOT_EVERY_MS = 60_000;
const SHOT_JITTER_MS = 20_000;
const FIRST_SHOT_MS = 4_000;

// Asks for the front camera. Small frames keep the photos light on data and storage. A
// webcam another app (or the camera check a moment ago) has only just let go of can fail
// once, so a busy camera is tried a few times. A refused permission is not.
async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  for (let attempt = 1; ; attempt++) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" }, audio: false });
    } catch (err) {
      const refused = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      if (refused || attempt >= 3) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
}

function stopStream(stream: MediaStream | null) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

const CAMERA_HELP = "Allow the camera when your browser asks. If you blocked it, tap the lock or camera sign next to the web address and allow it, then try again.";

// The "Start test" button for a webcam test: the camera has to work before the clock starts.
export function WebcamStartButton({ testId }: { testId: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<CameraState>("starting");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  async function check() {
    setState("starting");
    try {
      const s = await openCamera();
      if (!s) {
        setState("unsupported");
        return;
      }
      stopStream(stream.current);
      stream.current = s;
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      setState("on");
    } catch {
      setState("off");
    }
  }

  function close() {
    stopStream(stream.current);
    stream.current = null;
    setOpen(false);
  }

  // The camera is let go when the dialog closes or the page moves on to the test.
  useEffect(() => () => stopStream(stream.current), []);

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setOpen(true);
          void check();
        }}
      >
        <PlayCircle className="size-4" aria-hidden /> Start test
      </Button>
      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Camera check">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">Camera check</h2>
              <button type="button" onClick={close} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
                <X className="size-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-slate-600">This test uses your webcam. It takes a photo of you about every minute until you submit.</p>
            <div className="mt-4 overflow-hidden rounded-xl bg-slate-900 ring-1 ring-slate-200">
              <video ref={video} muted playsInline className={cn("aspect-[4/3] w-full -scale-x-100 object-cover", state === "on" ? "" : "opacity-0")} />
            </div>
            {state === "starting" ? <p className="mt-3 text-sm text-slate-600">Turning the camera on...</p> : null}
            {state === "on" ? <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-emerald-700"><Camera className="size-4" aria-hidden /> Camera is working. Keep your face in view.</p> : null}
            {state === "off" ? (
              <div className="mt-3 space-y-2 text-sm text-red-700">
                <p className="flex items-center gap-1.5 font-medium"><CameraOff className="size-4" aria-hidden /> The camera didn&apos;t start.</p>
                <p className="text-slate-600">{CAMERA_HELP}</p>
              </div>
            ) : null}
            {state === "unsupported" ? (
              <p className="mt-3 text-sm text-red-700">This browser can&apos;t use the camera here. Use Chrome on your phone or computer, and open the app with its https link.</p>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {state === "off" ? <Button type="button" variant="secondary" onClick={() => void check()}>Try again</Button> : null}
              {/* The camera is let go as the test starts, so the test screen can take it straight away. */}
              <form action={startMockTest} onSubmit={() => stopStream(stream.current)}>
                <input type="hidden" name="testId" value={testId} />
                <SubmitButton disabled={state !== "on"} pendingText="Starting...">Start test</SubmitButton>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

// Runs during a webcam test: a small live preview in the corner, a photo about every
// minute, and a warning if the camera stops. The centre sees when it was off.
export function WebcamWatcher({ attemptId }: { attemptId: string }) {
  const [state, setState] = useState<CameraState>("starting");
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopped = useRef(false);
  const lastReport = useRef<"on" | "off" | null>(null);

  function report(event: "on" | "off") {
    if (lastReport.current === event) return;
    lastReport.current = event;
    void reportCamera({ attemptId, event }).catch(() => {});
  }

  async function snap() {
    const v = video.current;
    if (!v || !v.videoWidth || stopped.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = Math.round((320 * v.videoHeight) / v.videoWidth) || 240;
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.6));
    if (!blob) return;
    const form = new FormData();
    form.set("attemptId", attemptId);
    form.set("photo", new File([blob], "webcam.jpg", { type: "image/jpeg" }));
    const result = await saveWebcamShot(form).catch(() => null);
    if (result && !result.ok && result.reason === "closed") stopped.current = true;
  }

  function schedule(delay: number) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (stopped.current) return;
      const live = stream.current?.getVideoTracks().some((t) => t.readyState === "live");
      if (live) await snap();
      schedule(SHOT_EVERY_MS + Math.random() * SHOT_JITTER_MS);
    }, delay);
  }

  // Shows the camera once the browser hands it over, and starts the photos.
  async function connect(s: MediaStream | null) {
    // The test ended (or the page closed) while the browser was still opening the camera.
    if (stopped.current) {
      stopStream(s);
      return;
    }
    if (!s) {
      setState("unsupported");
      report("off");
      return;
    }
    stopStream(stream.current);
    stream.current = s;
    for (const track of s.getVideoTracks()) {
      track.addEventListener("ended", () => {
        setState("off");
        report("off");
      });
    }
    if (video.current) {
      video.current.srcObject = s;
      await video.current.play().catch(() => {});
    }
    setState("on");
    report("on");
    schedule(FIRST_SHOT_MS);
  }

  function failed() {
    setState("off");
    report("off");
  }

  function start() {
    openCamera().then(connect, failed);
  }

  const onOpened = useEffectEvent((s: MediaStream | null) => void connect(s));
  const onFailed = useEffectEvent(failed);

  useEffect(() => {
    // Development mounts twice; the second mount must be allowed to run.
    stopped.current = false;
    openCamera().then(
      (s) => onOpened(s),
      () => onFailed(),
    );
    return () => {
      stopped.current = true;
      if (timer.current) clearTimeout(timer.current);
      stopStream(stream.current);
    };
  }, []);

  return (
    <>
      {/* Room at the bottom of the page, so the camera preview never covers the last thing on it. */}
      <div aria-hidden className="h-24 sm:h-28" />
      {state === "off" || state === "unsupported" ? (
        <div role="alert" className="fixed inset-x-3 top-20 z-40 mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl bg-red-600 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <span className="flex items-center gap-2">
            <CameraOff className="size-4 shrink-0" aria-hidden />
            {state === "unsupported" ? "This browser can't use the camera. The centre will see that it was off." : "Your camera is off. Turn it back on. The centre can see when it was off."}
          </span>
          {state === "off" ? (
            <Button
              type="button"
              size="sm"
              variant="light"
              onClick={() => {
                setState("starting");
                start();
              }}
            >
              Turn camera on
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="fixed bottom-3 right-3 z-40 w-28 overflow-hidden rounded-xl bg-slate-900 shadow-lg ring-2 ring-white sm:w-36" aria-label="Your camera">
        <video ref={video} muted playsInline className="aspect-[4/3] w-full -scale-x-100 object-cover" />
        <span
          className={cn(
            "absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white",
            state === "on" ? "bg-emerald-600" : state === "starting" ? "bg-slate-600" : "bg-red-600",
          )}
        >
          <span className={cn("size-1.5 rounded-full bg-white", state === "on" && "animate-pulse")} />
          {state === "on" ? "Camera on" : state === "starting" ? "Starting..." : "Camera off"}
        </span>
      </div>
    </>
  );
}
