import type { ReactNode } from "react";

export type DataTableTab = {
  value: string;
  label: string;
  count?: number;
};

type DataTableProps = {
  ariaLabel?: string;
  children: ReactNode;
  className?: string;
  activeTab?: string;
  tabs?: DataTableTab[];
  onTabChange?: (value: string) => void;
  toolbar?: ReactNode;
  footer?: ReactNode;
  scrollClassName?: string;
  tableClassName?: string;
};

export default function DataTable({
  ariaLabel,
  children,
  className,
  activeTab,
  tabs,
  onTabChange,
  toolbar,
  footer,
  scrollClassName,
  tableClassName,
}: DataTableProps) {
  return (
    <div className={`data-table-container${className ? ` ${className}` : ""}`}>
      {tabs && tabs.length > 0 && (
        <div className="data-table-tabs" role="tablist" aria-label={`${ariaLabel ?? "Table"} categories`}>
          {tabs.map((tab) => (
            <button
              aria-selected={activeTab === tab.value}
              className="data-table-tab"
              key={tab.value}
              onClick={() => onTabChange?.(tab.value)}
              role="tab"
              type="button"
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && <span className="data-table-tab-count">{tab.count}</span>}
            </button>
          ))}
        </div>
      )}
      {toolbar && <div className="data-table-toolbar">{toolbar}</div>}
      <div className={`data-table-scroll table-scroll${scrollClassName ? ` ${scrollClassName}` : ""}`}>
        <table aria-label={ariaLabel} className={`data-table-grid${tableClassName ? ` ${tableClassName}` : ""}`}>
          {children}
        </table>
      </div>
      {footer && <div className="data-table-footer">{footer}</div>}
    </div>
  );
}
