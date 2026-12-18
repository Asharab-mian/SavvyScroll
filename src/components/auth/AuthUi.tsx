import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const authInputClassName =
  "h-11 rounded-lg border-line bg-white pl-10 text-[15px] text-ink shadow-none placeholder:text-slate-gray/80 focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand-soft";

export const authPrimaryButtonClassName =
  "h-11 w-full rounded-lg bg-brand text-sm font-semibold text-white shadow-sm transition-all duration-150 ease-out hover:bg-brand-hover focus-visible:ring-2 focus-visible:ring-brand-line focus-visible:ring-offset-2";

export function FormHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-7">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-rose">
        {eyebrow}
      </p>
      <h1 className="mt-2 font-serif text-[1.75rem] font-semibold leading-tight tracking-tight text-matte-black">
        {title}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-gray">{description}</p>
    </div>
  );
}

export function FormAlert({
  tone,
  icon,
  children,
}: {
  tone: "error" | "notice";
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "mb-5 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-[13px] leading-relaxed text-charcoal",
        tone === "error"
          ? "border-dusty-rose/80 bg-soft-blush"
          : "border-hairline-gray bg-alabaster",
      )}
    >
      <span className="mt-0.5 shrink-0 text-muted-rose">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
