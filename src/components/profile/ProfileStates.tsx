import type { ReactNode } from "react";

export function ProfileSkeleton() {
  return (
    <div className="animate-pulse px-4 py-8 sm:px-8">
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:gap-10">
        <div className="h-28 w-28 rounded-full bg-alabaster sm:h-32 sm:w-32" />
        <div className="w-full flex-1 space-y-4">
          <div className="mx-auto h-7 w-40 rounded bg-alabaster sm:mx-0" />
          <div className="mx-auto h-4 w-32 rounded bg-alabaster sm:mx-0" />
          <div className="mx-auto h-16 w-full max-w-md rounded-xl bg-alabaster sm:mx-0" />
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-hairline-gray">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="h-16 bg-alabaster" />
            ))}
          </div>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-3 gap-1.5 sm:gap-2">
        {Array.from({ length: 9 }).map((_, index) => (
          <div key={index} className="aspect-square rounded-lg bg-alabaster" />
        ))}
      </div>
    </div>
  );
}

interface ProfileMessageProps {
  icon: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}

export function ProfileMessage({ icon, title, description, children }: ProfileMessageProps) {
  return (
    <div className="px-4 py-16 text-center sm:px-8">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-soft-blush text-muted-rose">
        {icon}
      </div>
      <h2 className="font-serif text-xl font-semibold text-matte-black">{title}</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-gray">
        {description}
      </p>
      {children && <div className="mt-6 flex justify-center gap-3">{children}</div>}
    </div>
  );
}
