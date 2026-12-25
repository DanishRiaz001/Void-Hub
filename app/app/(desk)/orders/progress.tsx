import { steps, type Progress } from "@/lib/orders/steps";

export function ProgressBar({ progress }: { progress: Progress }) {
  const colour = (index: number) => {
    if (index + 1 < progress.step) return "bg-brand";
    if (index + 1 > progress.step) return "bg-chip-hover";
    return progress.ownerMustAct ? "bg-act" : "bg-outline";
  };
  return (
    <div>
      <p className="mb-1.5 font-semibold">{progress.title}</p>
      <div aria-hidden="true" className="flex gap-1">
        {steps.map(({ stage }, index) => (
          <span key={stage} className={`h-2.5 flex-1 rounded-[3px] ${colour(index)}`} />
        ))}
      </div>
    </div>
  );
}
