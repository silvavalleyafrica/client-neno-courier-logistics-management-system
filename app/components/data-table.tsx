import type { ReactNode } from "react";
import { PackageSearch } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type TableEmptyStateProps = {
  action?: ReactNode;
  description?: string;
  icon?: LucideIcon;
  title: string;
};

export function TableEmptyState({
  action,
  description,
  icon: Icon = PackageSearch,
  title,
}: TableEmptyStateProps) {
  return (
    <div className="table-empty-state" role="status">
      <span className="table-empty-state-icon"><Icon size={18} /></span>
      <strong>{title}</strong>
      {description && <span>{description}</span>}
      {action && <div className="table-empty-state-action">{action}</div>}
    </div>
  );
}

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
    <div className={`data-table-container min-w-0 w-full${className ? ` ${className}` : ""}`}>
      {tabs && tabs.length > 0 && (
        <div
          className="data-table-tabs flex items-stretch gap-[5px] overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-app-border px-3.5 pt-[9px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-[680px]:px-2.5 dark:border-neutral-800"
          role="tablist"
          aria-label={`${ariaLabel ?? "Table"} categories`}
        >
          {tabs.map((tab) => (
            <button
              aria-selected={activeTab === tab.value}
              className={`data-table-tab relative inline-flex min-h-9 shrink-0 items-center gap-[7px] whitespace-nowrap rounded-none border-0 bg-transparent px-[9px] pb-2 text-[11px] font-semibold text-neutral-500 after:absolute after:inset-x-[7px] after:bottom-[-1px] after:h-0.5 after:rounded-t-sm after:bg-transparent aria-selected:text-neutral-900 aria-selected:after:bg-neutral-900 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 dark:aria-selected:text-neutral-50 dark:aria-selected:after:bg-neutral-100`}
              key={tab.value}
              onClick={() => onTabChange?.(tab.value)}
              role="tab"
              type="button"
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && <span className={`data-table-tab-count inline-flex h-[18px] min-w-5 items-center justify-center rounded px-[5px] text-[9px] font-bold ${activeTab === tab.value ? "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-100" : "bg-neutral-100 text-neutral-500 dark:bg-neutral-900 dark:text-neutral-400"}`}>{tab.count}</span>}
            </button>
          ))}
        </div>
      )}
      {toolbar && <div className="data-table-toolbar flex min-w-0 items-center justify-between gap-3 p-3.5 max-[680px]:flex-col max-[680px]:items-stretch max-[680px]:p-2.5 [&>.table-toolbar]:w-full">{toolbar}</div>}
      <div className={`data-table-scroll table-scroll w-full min-w-0${scrollClassName ? ` ${scrollClassName}` : ""}`}>
        <table
          aria-label={ariaLabel}
          className={`data-table-grid w-full border-separate border-spacing-0 text-left whitespace-nowrap text-neutral-700 dark:text-neutral-200 [&_thead_th]:h-[38px] [&_thead_th]:border-y [&_thead_th]:border-app-border [&_thead_th]:bg-neutral-50 [&_thead_th]:px-[15px] [&_thead_th]:py-[13px] [&_thead_th]:text-left [&_thead_th]:text-[11px] [&_thead_th]:font-semibold [&_thead_th]:text-neutral-500 [&_tbody_td]:h-16 [&_tbody_td]:border-b [&_tbody_td]:border-app-border [&_tbody_td]:px-[15px] [&_tbody_td]:py-2.5 [&_tbody_td]:text-[13px] [&_tbody_td]:text-neutral-700 [&_tbody_td]:align-middle [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-neutral-50 [&_tbody_tr:last-child_td]:border-b-0 [&_thead_th:first-child]:pl-3 [&_tbody_td:first-child]:pl-3 [.full-table-panel_&]:[&_thead_th]:py-[11px] [.full-table-panel_&]:[&_tbody_td]:h-[58px] max-[560px]:[&_thead_th]:px-[7px] max-[560px]:[&_tbody_td]:px-[7px] dark:[&_thead_th]:border-neutral-800 dark:[&_thead_th]:bg-neutral-900 dark:[&_thead_th]:text-neutral-400 dark:[&_tbody_td]:border-neutral-800 dark:[&_tbody_td]:text-neutral-300 dark:[&_tbody_tr:hover]:bg-neutral-900 ${tableClassName ?? ""}`}
        >
          {children}
        </table>
      </div>
      {footer && <div className="data-table-footer border-t border-app-border dark:border-neutral-800">{footer}</div>}
    </div>
  );
}
