import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type StatCardProps = {
  icon: LucideIcon;
  tone?: "blue" | "green" | "orange" | "red" | "purple";
  tag: string;
  label: string;
  value: ReactNode;
  unit?: string;
  caption: string;
  valueClassName?: string;
};

export default function StatCard({
  icon: Icon,
  tone = "blue",
  tag,
  label,
  value,
  unit,
  caption,
  valueClassName = "",
}: StatCardProps) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span className={`icon-badge ${tone}`}><Icon size={18} /></span>
        <span className="trend neutral">{tag}</span>
      </div>
      <p className="metric-label">{label}</p>
      <div className={`metric-value ${valueClassName}`.trim()}>
        {value}
        {unit && <span className="metric-unit">{unit}</span>}
      </div>
      <div className="metric-bottom"><span>{caption}</span></div>
    </article>
  );
}
