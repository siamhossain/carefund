import { HeartPulse } from "lucide-react";

export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="bg-brand grid size-9 place-items-center rounded-xl shadow-lg shadow-teal-500/30">
        <HeartPulse className="size-5 text-white" />
      </span>
      <span className="leading-tight">
        <span className="font-display gradient-text block text-lg font-bold">CareFund</span>
        {subtitle && <span className="block text-xs text-muted-foreground">{subtitle}</span>}
      </span>
    </div>
  );
}
