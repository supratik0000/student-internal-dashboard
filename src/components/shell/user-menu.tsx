import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { titleCase } from "@/lib/format";

export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-sm font-medium leading-tight text-slate-900">{user.name}</p>
        <p className="text-xs text-slate-500">{titleCase(user.role)}</p>
      </div>
      <span className="grid size-9 place-items-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
        {initials}
      </span>
      <div className="flex items-center gap-1">
        <Link
          href="/account/password"
          className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="Change password"
          title="Change password"
        >
          <KeyRound className="size-4" />
        </Link>
        <form action={logout}>
          <button
            type="submit"
            className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="size-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
