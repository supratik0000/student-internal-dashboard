"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { AlertTriangle, ArrowDown, ArrowUp, Camera, Clock, FileText, ImagePlus, Trash2, Upload } from "lucide-react";
import { closeWrittenTest, moveAnswerPage, removeAnswerPage, submitWrittenTest, uploadAnswerPage, type AnswerPage, type PageResult } from "../actions";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

type Question = { id: string; text: string; marks: string };

function clock(ms: number) {
  const total = Math.max(Math.ceil(ms / 1000), 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Phone photos are often 4 to 8 MB. Shrinking them to about 1600 pixels keeps handwriting
// readable and makes each page a few hundred KB, so uploads are quick on mobile data.
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
  return blob && blob.size < file.size ? new File([blob], "page.jpg", { type: "image/jpeg" }) : file;
}

export function WrittenRunner({
  attemptId,
  title,
  instructions,
  questions,
  paperUrl,
  initialPages,
  remainingMs,
  closesInMs,
}: {
  attemptId: string;
  title: string;
  instructions: string | null;
  questions: Question[];
  paperUrl: string | null;
  initialPages: AnswerPage[];
  remainingMs: number;
  closesInMs: number;
}) {
  const [pages, setPages] = useState(initialPages);
  const [writeLeft, setWriteLeft] = useState(remainingMs);
  const [uploadLeft, setUploadLeft] = useState(closesInMs);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [, startTransition] = useTransition();
  const finished = useRef(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const totalMarks = questions.reduce((a, q) => a + Number(q.marks), 0);

  // Hands in whatever is uploaded when the upload time ends, then shows the result page.
  const onTimeUp = useEffectEvent(() => {
    if (finished.current) return;
    finished.current = true;
    setSubmitting(true);
    const form = new FormData();
    form.set("attemptId", attemptId);
    startTransition(async () => {
      try {
        await closeWrittenTest(form);
      } finally {
        window.location.reload();
      }
    });
  });

  // Both clocks count down from the server's figures, so a wrong phone clock doesn't matter.
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      const gone = Date.now() - start;
      setWriteLeft(remainingMs - gone);
      setUploadLeft(closesInMs - gone);
      if (closesInMs - gone <= 0) {
        clearInterval(timer);
        onTimeUp();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [remainingMs, closesInMs]);

  function apply(result: PageResult | null) {
    if (!result) setError("Couldn't reach the centre's server. Check your internet and try again.");
    else if (!result.ok) setError(result.message);
    else {
      setError(null);
      setPages(result.pages);
    }
  }

  async function addFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setError(null);
    for (const [i, raw] of files.entries()) {
      setBusy(files.length > 1 ? `Uploading ${i + 1} of ${files.length}...` : "Uploading...");
      const file = await shrink(raw);
      const form = new FormData();
      form.set("attemptId", attemptId);
      form.set("file", file);
      const result = await uploadAnswerPage(form).catch(() => null);
      apply(result);
      if (!result?.ok) break;
    }
    setBusy(null);
    if (cameraInput.current) cameraInput.current.value = "";
    if (fileInput.current) fileInput.current.value = "";
  }

  async function change(work: () => Promise<PageResult>) {
    setBusy("Saving...");
    apply(await work().catch(() => null));
    setBusy(null);
  }

  function submit() {
    if (finished.current) return;
    setSubmitting(true);
    const form = new FormData();
    form.set("attemptId", attemptId);
    startTransition(async () => {
      const result = await submitWrittenTest(form).catch(() => null);
      if (result && !result.ok) {
        setError(result.message);
        setSubmitting(false);
        setConfirming(false);
        return;
      }
      finished.current = true;
      window.location.reload();
    });
  }

  const writing = writeLeft > 0;
  const lowTime = writing ? writeLeft < 5 * 60_000 : uploadLeft < 3 * 60_000;

  return (
    <div className="space-y-4">
      <div className="sticky top-16 z-30 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">
            {writing ? "Writing time" : "Upload your answer sheet now"} · {pages.length} {pages.length === 1 ? "page" : "pages"} uploaded
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-lg font-bold tabular-nums",
              lowTime ? "animate-pulse bg-red-50 text-red-700 ring-1 ring-red-200" : writing ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100" : "bg-accent-50 text-accent-700 ring-1 ring-accent-200",
            )}
            aria-live="polite"
            title={writing ? "Writing time left" : "Time left to upload"}
          >
            <Clock className="size-4" aria-hidden /> {clock(writing ? writeLeft : uploadLeft)}
          </span>
          <Button type="button" variant="accent" onClick={() => setConfirming(true)} disabled={submitting || !pages.length}>
            {submitting ? "Submitting..." : "Submit answer sheet"}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="min-w-0 space-y-4">
          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Questions</h2>
              <span className="text-xs font-semibold text-slate-500">{totalMarks} marks in all</span>
            </div>
            {instructions ? <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 ring-1 ring-slate-200">{instructions}</p> : null}
            {paperUrl ? (
              <a href={paperUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50">
                <FileText className="size-4" aria-hidden /> Open the question paper
              </a>
            ) : null}
            <ol className="mt-4 space-y-4">
              {questions.map((q, i) => (
                <li key={q.id} className="flex items-start gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-line text-sm font-medium leading-relaxed text-slate-900 sm:text-base">{q.text}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{Number(q.marks)} {Number(q.marks) === 1 ? "mark" : "marks"}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <aside className="h-fit space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/80 lg:sticky lg:top-36">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Your answer sheet</h2>
            <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-xs text-slate-600">
              <li>Write your answers on paper. Put the question number before each answer.</li>
              <li>Take a clear, bright photo of each page, in order.</li>
              <li>Check the pages below, then press Submit.</li>
            </ol>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" onClick={() => cameraInput.current?.click()} disabled={Boolean(busy) || submitting}>
              <Camera className="size-4" aria-hidden /> Take photo
            </Button>
            <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()} disabled={Boolean(busy) || submitting}>
              <ImagePlus className="size-4" aria-hidden /> Add files
            </Button>
          </div>
          {/* The camera input opens the phone's back camera; on a computer it opens the file picker. */}
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void addFiles(e.target.files)} />
          <input ref={fileInput} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => void addFiles(e.target.files)} />
          {busy ? (
            <p className="flex items-center gap-2 text-sm text-indigo-700"><Upload className="size-4 animate-bounce" aria-hidden /> {busy}</p>
          ) : null}
          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
            </p>
          ) : null}
          {pages.length ? (
            <ol className="grid grid-cols-2 gap-3">
              {pages.map((p, i) => (
                <li key={p.id} className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200">
                  <a href={p.url} target="_blank" rel="noreferrer" className="block">
                    {p.isPdf ? (
                      <span className="grid aspect-[3/4] place-items-center text-slate-500"><FileText className="size-8" aria-hidden /><span className="sr-only">PDF</span></span>
                    ) : (
                      <Image src={p.url} alt={`Page ${i + 1}`} width={300} height={400} unoptimized className="aspect-[3/4] w-full object-cover" />
                    )}
                  </a>
                  <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                    <span className="text-xs font-semibold text-slate-700">Page {i + 1}</span>
                    <span className="flex">
                      <button type="button" aria-label={`Move page ${i + 1} up`} disabled={i === 0 || Boolean(busy)} onClick={() => void change(() => moveAnswerPage({ attemptId, fileId: p.id, up: true }))} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30">
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button type="button" aria-label={`Move page ${i + 1} down`} disabled={i === pages.length - 1 || Boolean(busy)} onClick={() => void change(() => moveAnswerPage({ attemptId, fileId: p.id, up: false }))} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30">
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button type="button" aria-label={`Remove page ${i + 1}`} disabled={Boolean(busy)} onClick={() => void change(() => removeAnswerPage({ attemptId, fileId: p.id }))} className="rounded p-1 text-red-500 hover:bg-white disabled:opacity-30">
                        <Trash2 className="size-3.5" />
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-500">No pages yet. You can upload while you write, or after the writing time ends.</p>
          )}
        </aside>
      </div>

      {confirming ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Submit the answer sheet">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">Submit {pages.length} {pages.length === 1 ? "page" : "pages"}?</h2>
            <p className="mt-2 flex items-start gap-2 text-sm text-amber-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> You can&apos;t add or change pages after submitting. Check every page is clear and in order.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>Keep going</Button>
              <Button type="button" variant="accent" onClick={submit} disabled={submitting}>{submitting ? "Submitting..." : "Submit"}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
