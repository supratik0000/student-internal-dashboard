import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronUp, Globe, GraduationCap, Mail, MapPin, Phone } from "lucide-react";
import { getCentre, getCurrentSession } from "@/lib/queries";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/misc";

// New logos are uploaded files, but a link saved by the older form may still be on file.
export function logoSrc(url: string | null | undefined) {
  return url && /^(\/files\/|https?:\/\/)/.test(url) ? url : null;
}

// Wrap in Suspense, with CentreBrandFallback as the fallback. `onDark` is for the navy
// sidebar and other dark panels.
export async function CentreBrand({ subtitle, onDark = false }: { subtitle?: string; onDark?: boolean }) {
  await connection();
  const centre = await getCentre();
  const logo = logoSrc(centre?.logoUrl);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {logo ? (
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white p-0.5 shadow-sm ring-1 ring-slate-200/60">
          <Image src={logo} alt="" width={36} height={36} unoptimized className="size-9 rounded-lg object-contain" />
        </span>
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white">
          <GraduationCap className="size-5" aria-hidden />
        </span>
      )}
      <span className="min-w-0 leading-tight">
        <span className={cn("block text-sm font-bold", onDark ? "line-clamp-2 text-white" : "truncate text-slate-900")}>{centre?.name ?? "Student Dashboard"}</span>
        {subtitle ? <span className={cn("block truncate text-xs", onDark ? "text-accent-200" : "text-slate-500")}>{subtitle}</span> : null}
      </span>
    </span>
  );
}

export function CentreBrandFallback() {
  return <Skeleton className="h-10 w-40 max-w-full" />;
}

function telHref(phone: string) {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

// The website field used to accept any text, so never link it as typed.
function websiteHref(url: string) {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export function ContactLines({
  address,
  phone,
  altPhone,
  email,
  website,
  onDark = false,
}: {
  address?: string | null;
  phone?: string | null;
  altPhone?: string | null;
  email?: string | null;
  website?: string | null;
  onDark?: boolean;
}) {
  const phones = [phone, altPhone].filter((p): p is string => Boolean(p));
  const row = "flex items-start gap-2";
  const icon = cn("mt-0.5 size-3.5 shrink-0", onDark ? "text-accent-300" : "text-slate-400");
  const hover = onDark ? "hover:text-white" : "hover:text-indigo-600";
  const link = cn("break-all", hover);
  return (
    <ul className="space-y-1.5">
      {address ? (
        <li className={row}><MapPin className={icon} aria-hidden /><span className="min-w-0 whitespace-pre-line">{address}</span></li>
      ) : null}
      {phones.length ? (
        <li className={row}>
          <Phone className={icon} aria-hidden />
          <span className="min-w-0">
            {phones.map((p) => <a key={p} href={telHref(p)} className={cn("mr-3 inline-block", hover)}>{p}</a>)}
          </span>
        </li>
      ) : null}
      {email ? (
        <li className={row}><Mail className={icon} aria-hidden /><a href={`mailto:${email}`} className={link}>{email}</a></li>
      ) : null}
      {website ? (
        <li className={row}>
          <Globe className={icon} aria-hidden />
          <a href={websiteHref(website)} target="_blank" rel="noreferrer" className={link}>{website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</a>
        </li>
      ) : null}
    </ul>
  );
}

// Shown under the menu, so everyone who logs in can reach the centre.
export async function CentreContact() {
  await connection();
  const [centre, session] = await Promise.all([getCentre(), getCurrentSession()]);
  if (!centre) return null;
  return (
    <details className="group border-t border-white/10">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 text-sm font-medium text-slate-300 hover:text-white [&::-webkit-details-marker]:hidden">
        Centre contact
        <ChevronUp className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 px-5 pb-4 text-xs text-slate-400">
        {session ? <p>Session {session.name} ({formatDate(session.startDate)} – {formatDate(session.endDate)})</p> : null}
        <ContactLines address={centre.address} phone={centre.phone} altPhone={centre.altPhone} email={centre.email} website={centre.website} onDark />
        <Link href="/#contact" className="inline-block font-medium text-accent-300 hover:text-accent-200">Home page and branches</Link>
      </div>
    </details>
  );
}
