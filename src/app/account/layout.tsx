import { Suspense, type ReactNode } from "react";
import { CentreBrand, CentreBrandFallback } from "@/components/shell/centre-brand";
import { UserMenu } from "@/components/shell/user-menu";
import { Skeleton } from "@/components/ui/misc";

// Open to every role, so it has no menu of its own. The user menu stays here
// so someone who must change their password can still log out.
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
        <Suspense fallback={<CentreBrandFallback />}>
          <CentreBrand />
        </Suspense>
        <Suspense fallback={<Skeleton className="h-9 w-24" />}>
          <UserMenu />
        </Suspense>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
