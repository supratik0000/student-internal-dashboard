import { Suspense, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getStudentByUserId } from "@/lib/queries";
import { CentreBrand, CentreBrandFallback, CentreContact } from "./centre-brand";
import { MobileNav } from "./mobile-nav";
import { NavLinks, NavLinksFallback, type NavItem } from "./nav-links";
import { UserMenu } from "./user-menu";
import { PageSkeleton, Skeleton } from "@/components/ui/misc";

const forEveryone = (items: NavItem[]) => items.filter((item) => !item.superAdminOnly);

// The menu needs the session too, so links only a super admin can use stay out of the
// frame and join in once the role is known.
async function menuFor(items: NavItem[]) {
  const user = await getCurrentUser();
  // A new student sees no menu until the sign-up steps are done, so they finish them first.
  if (user?.role === "student" && (await getStudentByUserId(user.id))?.onboardingStep !== "done") return [];
  return user?.role === "super_admin" ? items : forEveryone(items);
}

async function SideMenu({ items }: { items: NavItem[] }) {
  return <NavLinks items={await menuFor(items)} />;
}

async function PhoneMenu({ items, ...props }: ComponentProps<typeof MobileNav>) {
  return <MobileNav items={await menuFor(items)} {...props} />;
}

// The frame is static so it renders instantly; anything that reads the session
// or the centre details (the brand, the menu, the user menu and the page content)
// streams in behind Suspense boundaries.
export function AppShell({
  title,
  home,
  nav,
  children,
}: {
  title: string;
  home: string;
  nav: NavItem[];
  children: ReactNode;
}) {
  // The sidebar and phone drawer are dark; the phone header is light.
  const darkBrand = (
    <Suspense fallback={<CentreBrandFallback />}>
      <CentreBrand subtitle={title} onDark />
    </Suspense>
  );
  const brand = (
    <Suspense fallback={<CentreBrandFallback />}>
      <CentreBrand subtitle={title} />
    </Suspense>
  );
  const contact = (
    <Suspense fallback={null}>
      <CentreContact />
    </Suspense>
  );

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 shrink-0 bg-gradient-to-b from-navy-900 via-navy-900 to-navy-800 md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Link href={home} className="flex h-16 shrink-0 items-center border-b border-white/10 px-5">
            {darkBrand}
          </Link>
          <nav className="min-h-0 flex-1 overflow-y-auto p-3" aria-label="Main">
            <Suspense fallback={<NavLinksFallback items={forEveryone(nav)} />}>
              <SideMenu items={nav} />
            </Suspense>
          </nav>
          {contact}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Suspense fallback={null}>
              <PhoneMenu items={nav} title={title} brand={darkBrand} contact={contact} />
            </Suspense>
            <Link href={home} className="min-w-0 md:hidden">
              {brand}
            </Link>
          </div>
          <Suspense fallback={<Skeleton className="h-9 w-40" />}>
            <UserMenu />
          </Suspense>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
