import type { ScoreContributor } from "@/lib/compatibility";

// "What moved your score": the few ingredients that pulled this product's
// score up or down the most for the viewer's profile. impact is in points
// on the 0-100 scale relative to a neutral ingredient.
function formatImpact(impact: number): string {
  const rounded = Math.round(impact * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

function Row({ item, tone }: { item: ScoreContributor; tone: "up" | "down" }) {
  return (
    <p className="flex items-baseline justify-between gap-3 font-sans text-[12px] font-light text-bronze2">
      <span className="min-w-0 truncate">{item.name}</span>
      <span className={`shrink-0 font-mono text-[10px] ${tone === "up" ? "text-green" : "text-amber"}`}>
        {formatImpact(item.impact)}
      </span>
    </p>
  );
}

export default function ScoreMovers({
  topHelped,
  topHurt,
}: {
  topHelped: ScoreContributor[];
  topHurt: ScoreContributor[];
}) {
  if (topHelped.length === 0 && topHurt.length === 0) return null;

  return (
    <div className="mt-1.5">
      <p className="font-mono text-[9px] font-medium text-bronze">What moved your score</p>
      <div className="mt-0.5 space-y-1">
        {topHelped.length > 0 && (
          <div className="space-y-0.5">
            <p className="font-sans text-[10px] text-muted">Helping</p>
            {topHelped.map((item) => (
              <Row key={`up-${item.position}-${item.name}`} item={item} tone="up" />
            ))}
          </div>
        )}
        {topHurt.length > 0 && (
          <div className="space-y-0.5">
            <p className="font-sans text-[10px] text-muted">Holding it back</p>
            {topHurt.map((item) => (
              <Row key={`down-${item.position}-${item.name}`} item={item} tone="down" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
