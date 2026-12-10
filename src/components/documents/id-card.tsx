import type { ReactNode } from "react";
import Image from "next/image";
import { GraduationCap, UserRound } from "lucide-react";
import { formatDate } from "@/lib/format";
import type { IdCardData } from "@/lib/domain/id-card";

// The whole card design lives in this file. To match a sample card, change IdCardFront and
// IdCardBack; the pages and the data stay as they are. Sizes are in mm and pt so the card comes
// out at the standard 85.6 x 54 mm on paper when printed at 100%.
const face =
  "flex h-[54mm] w-[85.6mm] shrink-0 flex-col overflow-hidden rounded-[3mm] border border-slate-300 bg-white text-slate-900 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";

function Detail({ label, clamp, children }: { label: string; clamp?: boolean; children: ReactNode }) {
  return (
    <div className="flex gap-[1.5mm]">
      <dt className="w-[13mm] shrink-0 text-slate-500">{label}</dt>
      <dd className={clamp ? "line-clamp-2 min-w-0 font-medium" : "min-w-0 truncate font-medium"}>{children}</dd>
    </div>
  );
}

function IdCardFront({ card }: { card: IdCardData }) {
  const { centre } = card;
  return (
    <div className={face}>
      <div className="flex h-[12mm] shrink-0 items-center gap-[2mm] bg-indigo-700 px-[3mm] text-white">
        <span className="grid size-[8.5mm] shrink-0 place-items-center overflow-hidden rounded-[1mm] bg-white text-indigo-700">
          {centre.logoUrl ? (
            <Image src={centre.logoUrl} alt="" width={32} height={32} unoptimized className="size-full object-contain" />
          ) : (
            <GraduationCap className="size-[5mm]" aria-hidden />
          )}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 text-[9pt] font-bold leading-tight">{centre.name}</span>
          <span className="block text-[6pt] uppercase leading-none tracking-wider text-indigo-100">Student ID card</span>
        </span>
      </div>

      <div className="flex min-h-0 flex-1 gap-[3mm] px-[3mm] py-[2.5mm]">
        <div className="grid h-[28mm] w-[22mm] shrink-0 place-items-center overflow-hidden rounded-[1mm] border border-slate-200 bg-slate-100 text-slate-400">
          {card.photoUrl ? (
            <Image src={card.photoUrl} alt={`Photo of ${card.name}`} width={83} height={106} unoptimized className="size-full object-cover" />
          ) : (
            <UserRound className="size-[12mm]" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[10pt] font-bold leading-tight">{card.name}</p>
          <dl className="mt-[1.5mm] space-y-[0.7mm] text-[7pt] leading-tight">
            <Detail label="Student ID"><span className="font-mono">{card.studentCode}</span></Detail>
            <Detail label="Course" clamp>{card.courses || "—"}</Detail>
            <Detail label="Batch" clamp>{card.batches || "—"}</Detail>
            <Detail label="Session">{card.sessionName}</Detail>
          </dl>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-[2mm] bg-indigo-50 px-[3mm] py-[1mm] text-[6.5pt] font-medium text-indigo-900">
        <span>Valid until {formatDate(card.validUntil)}</span>
        {centre.phone ? <span className="truncate">Phone: {centre.phone}</span> : null}
      </div>
    </div>
  );
}

function IdCardBack({ card }: { card: IdCardData }) {
  const { centre } = card;
  const phones = [centre.phone, centre.altPhone].filter(Boolean).join(", ");
  return (
    <div className={face}>
      <div className="flex min-h-0 flex-1 gap-[3mm] p-[3mm]">
        <div className="flex min-w-0 flex-1 flex-col text-[7pt] leading-snug">
          <p className="text-[6pt] font-semibold uppercase tracking-wide text-slate-500">If found, please return to</p>
          <p className="mt-[0.5mm] line-clamp-2 text-[8.5pt] font-bold leading-tight">{centre.name}</p>
          {centre.address ? <p className="mt-[0.5mm] line-clamp-3 text-slate-700">{centre.address}</p> : null}
          {phones ? <p className="truncate text-slate-700">{phones}</p> : null}
          {centre.email ? <p className="truncate text-slate-700">{centre.email}</p> : null}
          {centre.website ? <p className="truncate text-slate-700">{centre.website}</p> : null}
          <p className="mt-auto w-[30mm] border-t border-slate-400 pt-[0.5mm] text-[6pt] text-slate-600">Authorised signatory</p>
        </div>
        <div className="flex w-[32mm] shrink-0 flex-col items-center">
          {/* The SVG is generated on the server from our own link, never from typed text. */}
          <div
            role="img"
            aria-label="QR code that opens the page confirming this card"
            className="size-[32mm] [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: card.qrSvg }}
          />
          <p className="mt-[0.5mm] text-[6pt] text-slate-600">Scan to check this card</p>
        </div>
      </div>
      <p className="shrink-0 bg-indigo-700 px-[3mm] py-[1mm] text-center text-[6pt] text-white">
        Valid for session {card.sessionName} only
      </p>
    </div>
  );
}

// Front and back side by side on paper, ready to cut out, fold and laminate.
export function IdCard({ card }: { card: IdCardData }) {
  return (
    <div className="flex break-inside-avoid flex-wrap justify-center gap-[2mm] max-[360px]:[zoom:0.85] print:flex-nowrap">
      <IdCardFront card={card} />
      <IdCardBack card={card} />
    </div>
  );
}
