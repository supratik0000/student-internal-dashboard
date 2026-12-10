import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  BookOpen,
  Brain,
  BriefcaseBusiness,
  CalendarDays,
  Calculator,
  ChartLine,
  Cloud,
  Code2,
  Database,
  Globe,
  GraduationCap,
  Handshake,
  Laptop,
  Mail,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  Target,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { CentreBrand, CentreBrandFallback, ContactLines, logoSrc } from "@/components/shell/centre-brand";
import { getCentre, listBranches, listCoursesForSignup, listOpenBatchTimes } from "@/lib/queries";
import { formatINR, formatTime, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";

// What the centre offers, from its Admissions Open poster.
const FEATURES: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: Wrench, title: "100% practical training", text: "Learn by building, with live projects from the first week." },
  { icon: Target, title: "Placement preparation", text: "Practise with previous year papers from 150+ companies." },
  { icon: MessagesSquare, title: "Mock interviews", text: "Interview practice and resume building with feedback." },
  { icon: Handshake, title: "HR referrals", text: "Career guidance and referrals when you are ready." },
  { icon: CalendarDays, title: "Weekend & weekday batches", text: "Pick the timing that fits your college schedule." },
  { icon: Laptop, title: "Offline or online", text: "Join at a branch in Kolkata or live on Google Meet." },
];

// Picks an icon and colour for a course from words in its name.
const COURSE_ICONS: Array<[RegExp, LucideIcon]> = [
  [/\bai\b|generative/i, Sparkles],
  [/machine learning|data science|analytics/i, Brain],
  [/cyber|security/i, ShieldCheck],
  [/cloud/i, Cloud],
  [/devops|deploy/i, Workflow],
  [/database|sql/i, Database],
  [/web|frontend/i, Globe],
  [/java|programming|backend|stack/i, Code2],
  [/placement|interview/i, BriefcaseBusiness],
  [/commerce|b\.com|tally|account/i, Calculator],
  [/marketing/i, Megaphone],
  [/tuition|class \d|school/i, GraduationCap],
  [/data/i, ChartLine],
];
const COURSE_COLOURS = [
  "bg-indigo-50 text-indigo-600 ring-indigo-100",
  "bg-accent-50 text-accent-600 ring-accent-100",
  "bg-emerald-50 text-emerald-600 ring-emerald-100",
  "bg-sky-50 text-sky-600 ring-sky-100",
  "bg-rose-50 text-rose-600 ring-rose-100",
  "bg-violet-50 text-violet-600 ring-violet-100",
];
function courseIcon(name: string) {
  return COURSE_ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? BookOpen;
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="min-w-0">
            <Suspense fallback={<CentreBrandFallback />}>
              <CentreBrand />
            </Suspense>
          </Link>
          <nav className="flex shrink-0 items-center gap-1 sm:gap-2">
            <a href="#courses" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 md:inline-block">Courses</a>
            <a href="#why" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 md:inline-block">Why us</a>
            <a href="#contact" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 md:inline-block">Contact</a>
            <LinkButton href="/login" variant="ghost">Log in</LinkButton>
            <LinkButton href="/register">Join now</LinkButton>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-navy-950 via-navy-800 to-indigo-700 text-white">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[28rem] rounded-full bg-indigo-500/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/3 size-96 rounded-full bg-accent-400/20 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:28px_28px]"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.25fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-accent-400/15 px-3 py-1 text-xs font-semibold text-accent-200 ring-1 ring-inset ring-accent-300/30">
              <span className="size-1.5 rounded-full bg-accent-300" /> Admissions open · Offline & online batches
            </p>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-6xl">
              Learn today.
              <span className="block bg-gradient-to-r from-accent-200 via-accent-300 to-accent-400 bg-clip-text text-transparent">Lead tomorrow.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-indigo-100">
              Industry-focused training in AI, programming, cloud and placement preparation. Start with a free demo class, at a branch or online.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/register" variant="accent" className="h-12 px-6 text-base">
                Book a free demo class <ArrowRight className="size-4" aria-hidden />
              </LinkButton>
              <LinkButton href="/login" variant="glass" className="h-12 px-6 text-base">Student / parent login</LinkButton>
            </div>
            <p className="mt-8 text-sm font-semibold tracking-[0.2em] text-indigo-200 uppercase">Learn · Prepare · Get placed</p>
          </div>
          <Suspense fallback={<Skeleton className="h-80 bg-white/10" />}>
            <HeroCard />
          </Suspense>
        </div>
      </section>

      <main>
        {/* Why us */}
        <section id="why" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20">
          <SectionTitle eyebrow="Why students choose us" title="Everything you need to get placed" />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }, i) => (
              <Card key={title} className="group p-6 transition hover:-translate-y-0.5 hover:shadow-lg">
                <span className={cn("grid size-12 place-items-center rounded-2xl ring-1", COURSE_COLOURS[i % COURSE_COLOURS.length])}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
              </Card>
            ))}
          </div>
        </section>

        {/* Courses */}
        <section id="courses" className="scroll-mt-20 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Our courses" title="Pick your track" />
            <Suspense
              fallback={
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2].map((i) => <Skeleton key={i} className="h-56" />)}
                </div>
              }
            >
              <Courses />
            </Suspense>
          </div>
        </section>

        {/* Call to action */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-accent-300 via-accent-400 to-accent-500 p-8 text-navy-950 shadow-xl shadow-accent-600/20 sm:p-12">
            <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-56 rounded-full bg-white/25" />
            <div className="relative flex flex-wrap items-center justify-between gap-6">
              <div className="max-w-xl">
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Not sure which course is right for you?</h2>
                <p className="mt-2 text-navy-800">Book a free demo class. Meet the teacher, see how we teach, then decide.</p>
              </div>
              <LinkButton href="/register" className="h-12 bg-navy-900 px-6 text-base text-white shadow-lg hover:bg-navy-800">
                Book a free demo <ArrowRight className="size-4" aria-hidden />
              </LinkButton>
            </div>
          </div>
        </section>

        {/* Outside Suspense, so the link from the app's Centre contact menu can land on it. */}
        <section id="contact" className="scroll-mt-20 bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <SectionTitle eyebrow="Visit or call us" title="Our branches" />
            <Suspense fallback={<Skeleton className="mt-10 h-40" />}>
              <Contact />
            </Suspense>
          </div>
        </section>
      </main>

      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </div>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-600">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
      <div className="mx-auto mt-4 h-1 w-16 rounded-full bg-gradient-to-r from-indigo-500 to-accent-400" />
    </div>
  );
}

async function HeroCard() {
  await connection();
  const [centre, courses, branches] = await Promise.all([getCentre(), listCoursesForSignup(), listBranches({ activeOnly: true })]);
  const logo = logoSrc(centre?.logoUrl);
  const facts = [
    { value: String(courses.length), label: courses.length === 1 ? "Course" : "Courses" },
    { value: String(Math.max(branches.length, 1)), label: branches.length === 1 ? "Branch" : "Branches" },
    { value: "Free", label: "Demo class" },
  ];
  return (
    <div className="relative rounded-3xl bg-white/10 p-6 shadow-2xl ring-1 ring-white/20 backdrop-blur sm:p-8">
      <div className="flex items-center gap-4">
        {logo ? (
          <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-lg">
            <Image src={logo} alt="" width={72} height={72} unoptimized className="size-[72px] rounded-xl object-contain" />
          </span>
        ) : null}
        <div className="min-w-0">
          <p className="text-xl font-bold leading-tight">{centre?.name ?? "Our centre"}</p>
          <p className="mt-1 text-sm text-indigo-100">Kolkata · Offline & online</p>
        </div>
      </div>
      <dl className="mt-8 grid grid-cols-3 gap-3">
        {facts.map((f) => (
          <div key={f.label} className="rounded-2xl bg-white/10 px-3 py-4 text-center ring-1 ring-white/10">
            <dt className="sr-only">{f.label}</dt>
            <dd className="text-2xl font-extrabold text-accent-300">{f.value}</dd>
            <dd className="mt-0.5 text-xs text-indigo-100">{f.label}</dd>
          </div>
        ))}
      </dl>
      {centre?.phone ? (
        <a
          href={`tel:${centre.phone.replace(/[^\d+]/g, "")}`}
          className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-navy-900 shadow hover:bg-indigo-50"
        >
          <Phone className="size-4 text-indigo-600" aria-hidden /> Call {centre.phone}
        </a>
      ) : null}
    </div>
  );
}

async function Courses() {
  await connection();
  const [courses, times] = await Promise.all([listCoursesForSignup(), listOpenBatchTimes()]);
  if (!courses.length) return <p className="mt-10 text-center text-sm text-slate-500">Ask the centre about the courses on offer.</p>;
  return (
    <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((c, i) => {
        const Icon = courseIcon(c.name);
        const batches = times.filter((b) => b.courseId === c.id);
        return (
          <Card key={c.id} className="group flex flex-col p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:ring-indigo-200">
            <div className="flex items-start gap-4">
              <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl ring-1", COURSE_COLOURS[i % COURSE_COLOURS.length])}>
                <Icon className="size-6" aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900">{c.name}</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
                  {c.durationMonths ? <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">{c.durationMonths} months</span> : null}
                  {c.totalFee > 0 ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">from {formatINR(c.totalFee)}</span> : null}
                </div>
              </div>
            </div>
            {c.description ? <p className="mt-4 whitespace-pre-line text-sm text-slate-600">{c.description}</p> : null}
            {c.subjects.length ? (
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Subjects">
                {c.subjects.map((name) => (
                  <li key={name} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">{name}</li>
                ))}
              </ul>
            ) : null}
            {batches.length ? (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Batch timings</p>
                <ul className="mt-2 space-y-2 text-sm">
                  {batches.map((b) => (
                    <li key={b.id}>
                      <p className="font-medium text-slate-700">{b.name}</p>
                      <p className="text-xs text-slate-500">
                        {[b.days.join(", "), b.startTime ? `${formatTime(b.startTime)} – ${formatTime(b.endTime)}` : null, titleCase(b.mode), b.branchName]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Link href="/register" className="mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold text-indigo-600 group-hover:text-indigo-700">
              Book a free demo <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </Card>
        );
      })}
    </div>
  );
}

async function Contact() {
  await connection();
  const [centre, branches] = await Promise.all([getCentre(), listBranches({ activeOnly: true })]);
  if (!centre) return null;
  const phone = centre.phone?.replace(/[^\d]/g, "");
  return (
    <>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {phone ? (
          <a href={`tel:${phone}`} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">
            <Phone className="size-4" aria-hidden /> Call {centre.phone}
          </a>
        ) : null}
        {phone ? (
          <a
            href={`https://wa.me/91${phone.slice(-10)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <MessageCircle className="size-4" aria-hidden /> WhatsApp us
          </a>
        ) : null}
        {centre.email ? (
          <a href={`mailto:${centre.email}`} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
            <Mail className="size-4" aria-hidden /> {centre.email}
          </a>
        ) : null}
      </div>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {branches.map((b) => (
          <Card key={b.id} className="p-5 text-sm text-slate-600">
            <h3 className="mb-2 font-bold text-slate-900">{b.name}</h3>
            {b.address || b.phone || b.email ? (
              <ContactLines address={b.address} phone={b.phone} email={b.email} />
            ) : (
              <p className="text-slate-500">Call us for directions.</p>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}

async function Footer() {
  await connection();
  const centre = await getCentre();
  if (!centre) return null;
  return (
    <footer className="bg-navy-950 text-slate-400">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3">
        <div>
          <p className="text-lg font-bold text-white">{centre.name}</p>
          <p className="mt-2 text-sm">Learn · Prepare · Get placed</p>
          {centre.gstNumber ? <p className="mt-2 text-xs">GSTIN {centre.gstNumber}</p> : null}
        </div>
        <div className="text-sm">
          <p className="mb-3 font-semibold text-white">Contact</p>
          <ContactLines address={centre.address} phone={centre.phone} altPhone={centre.altPhone} email={centre.email} website={centre.website} onDark />
        </div>
        <div className="text-sm">
          <p className="mb-3 font-semibold text-white">Students and parents</p>
          <ul className="space-y-2">
            <li><Link href="/register" className="hover:text-white">Create an account</Link></li>
            <li><Link href="/login" className="hover:text-white">Log in</Link></li>
            <li><a href="#courses" className="hover:text-white">Courses</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
