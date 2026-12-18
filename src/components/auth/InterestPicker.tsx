import {
  BookOpen,
  Brain,
  Briefcase,
  Check,
  Code2,
  Cpu,
  FlaskConical,
  Landmark,
  Languages,
  Palette,
  Sigma,
  type LucideIcon,
} from "lucide-react";
import { STUDY_INTERESTS } from "@/lib/studyInterests";
import { cn } from "@/lib/utils";

const INTEREST_ICONS: Record<string, LucideIcon> = {
  Math: Sigma,
  Science: FlaskConical,
  Books: BookOpen,
  Programming: Code2,
  History: Landmark,
  Languages: Languages,
  Arts: Palette,
  Business: Briefcase,
  Technology: Cpu,
  Philosophy: Brain,
};

interface InterestPickerProps {
  value: string[];
  onChange: (next: string[]) => void;
  max?: number;
}

/**
 * The main study interest selector used on the sign-up form.
 * Learners can pick up to `max` subjects; the feed is tailored around them.
 */
export function InterestPicker({ value, onChange, max = 3 }: InterestPickerProps) {
  const toggle = (interest: string) => {
    if (value.includes(interest)) {
      onChange(value.filter((item) => item !== interest));
      return;
    }
    if (value.length >= max) return;
    onChange([...value, interest]);
  };

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Main study interests">
      {STUDY_INTERESTS.map((interest) => {
        const selected = value.includes(interest);
        const disabled = !selected && value.length >= max;
        const Icon = INTEREST_ICONS[interest] ?? BookOpen;

        return (
          <button
            key={interest}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => toggle(interest)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-all duration-150 ease-out focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-line focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-40",
              selected
                ? "border-brand-line bg-brand-soft text-brand"
                : "border-line bg-white text-slate-gray hover:border-brand-line hover:bg-brand-soft/50 hover:text-brand",
            )}
          >
            <Icon
              className={cn("h-3.5 w-3.5 shrink-0", selected ? "text-brand" : "text-slate-gray")}
            />
            {interest}
            {selected && <Check className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={2.5} />}
          </button>
        );
      })}
    </div>
  );
}
