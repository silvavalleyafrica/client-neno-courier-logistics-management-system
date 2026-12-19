import { ArrowRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type StatCardProps = {
  icon: LucideIcon;
  tone?: "blue" | "green" | "orange" | "red" | "purple";
  tag: string;
  label: string;
  value: ReactNode;
  unit?: string;
  caption: string;
  href: string;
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
  href,
  valueClassName = "",
}: StatCardProps) {
  return (
    <a className="metric-card metric-card-link" href={href} aria-label={`${label}. View details`}>
      <div className="metric-top">
        <span className={`icon-badge ${tone}`}><Icon size={18} /></span>
        <span className="trend neutral">{tag}</span>
      </div>
      <p className="metric-label">{label}</p>
      <div className={`metric-value ${valueClassName}`.trim()}>
        {value}
        {unit && <span className="metric-unit">{unit}</span>}
      </div>
      <div className="metric-bottom"><span>{caption}</span><span className="metric-detail-link">Details <ArrowRight size={13} /></span></div>
    </a>
  );
}
