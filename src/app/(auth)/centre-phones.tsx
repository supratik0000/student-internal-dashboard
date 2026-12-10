import { connection } from "next/server";
import { Phone } from "lucide-react";
import { getCentre } from "@/lib/queries";

// The centre's numbers, for anyone who can't log in. Wrap in Suspense.
export async function CentrePhones({ lead }: { lead: string }) {
  await connection();
  const centre = await getCentre();
  const phones = [centre?.phone, centre?.altPhone].filter((p): p is string => Boolean(p));
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200/70">
      <Phone className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden />
      <p>
        {lead}{" "}
        {phones.length ? (
          <>
            Call{" "}
            {phones.map((phone, i) => (
              <span key={phone}>
                {i ? " or " : null}
                <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-indigo-600 hover:text-indigo-700">
                  {phone}
                </a>
              </span>
            ))}
            .
          </>
        ) : (
          "Please ask at the office."
        )}
      </p>
    </div>
  );
}
