import Image from "next/image";
import { CameraOff, FileText } from "lucide-react";
import { formatDateTime } from "@/lib/format";

type SittingFile = { id: string; url: string; isPdf: boolean; at: Date };

// The answer sheet, page by page. Photos show full width so handwriting is readable; a PDF
// shows in a frame with a link to open it on its own.
export function AnswerPages({ pages }: { pages: SittingFile[] }) {
  if (!pages.length) return <p className="px-5 py-6 text-sm text-slate-500">No pages were uploaded.</p>;
  return (
    <ol className="space-y-6 p-5">
      {pages.map((p, i) => (
        <li key={p.id}>
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Page {i + 1}</span>
            <a href={p.url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:text-indigo-700">Open full size</a>
          </div>
          {p.isPdf ? (
            <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <iframe src={p.url} title={`Answer sheet page ${i + 1}`} className="h-[75vh] w-full bg-slate-50" />
              <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 border-t border-slate-200 px-3 py-2 text-sm text-indigo-600">
                <FileText className="size-4" aria-hidden /> Open the PDF
              </a>
            </div>
          ) : (
            <Image src={p.url} alt={`Answer sheet page ${i + 1}`} width={1600} height={2200} unoptimized className="h-auto w-full rounded-xl bg-slate-50 ring-1 ring-slate-200" />
          )}
        </li>
      ))}
    </ol>
  );
}

// Webcam photos taken during the test, with the times the camera was off.
export function WebcamShots({ shots, events }: { shots: SittingFile[]; events: Array<{ at: string; event: "off" | "on" }> }) {
  const offs = events.filter((e) => e.event === "off");
  return (
    <div className="space-y-4 p-5">
      {offs.length ? (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-800 ring-1 ring-red-200">
          <p className="flex items-center gap-1.5 font-semibold">
            <CameraOff className="size-4" aria-hidden /> The camera went off {offs.length} {offs.length === 1 ? "time" : "times"}
          </p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {events.map((e, i) => (
              <li key={i}>
                {e.event === "off" ? "Off" : "Back on"} at {formatDateTime(new Date(e.at))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {shots.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {shots.map((shot) => (
            <li key={shot.id}>
              <a href={shot.url} target="_blank" rel="noreferrer" className="block">
                <Image src={shot.url} alt={`Webcam photo at ${formatDateTime(shot.at)}`} width={320} height={240} unoptimized className="aspect-[4/3] h-auto w-full rounded-lg bg-slate-100 object-cover ring-1 ring-slate-200" />
              </a>
              <p className="mt-1 text-xs text-slate-500">{formatDateTime(shot.at)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No webcam photos were saved.</p>
      )}
    </div>
  );
}
