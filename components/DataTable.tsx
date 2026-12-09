import React, { memo, useId, useMemo } from 'react';
import SortableHeader from './SortableHeader';
import ExportTableButton from './ExportTableButton';
import PrintTableButton from './PrintTableButton';

interface Column<TRow> {
  key: string;
  label: string;
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string;
  minWidth?: string;
  maxWidth?: string;
  cellClassName?: string | ((row: TRow, index: number) => string);
  headerClassName?: string;
  footerClassName?: string;
  footer?: React.ReactNode | ((data: TRow[]) => React.ReactNode);
  render?: (row: TRow, index: number) => React.ReactNode;
}

interface DataTableProps<TRow> {
  columns: Column<TRow>[];
  data: TRow[];
  emptyMessage?: string;
  actions?: (row: TRow, index: number) => React.ReactNode;
  exportFilename?: string;
  theme?: 'default' | 'emerald';
  fixedLayout?: boolean;
  /** Minimum table width in px. Below this the wrapper scrolls horizontally
   * instead of crushing columns (percentage widths + table-fixed). */
  minWidth?: number;
}

function DataTableInner<TRow extends { _id?: unknown; [key: string]: unknown }>({ columns, data, emptyMessage = 'No data available.', actions, exportFilename, theme = 'default', fixedLayout = false, minWidth }: DataTableProps<TRow>) {
  const tableIdBase = useId();
  const tableId = useMemo(() => `data-table-${tableIdBase.replace(/:/g, '')}`, [tableIdBase]);
  const totalColumns = columns.length + (actions ? 1 : 0);
  const isEmerald = theme === 'emerald';
  const hasFooter = columns.some(col => col.footer !== undefined);

  const getAlignClass = (align?: 'left' | 'center' | 'right') => {
    if (align === 'center') return ' text-center';
    if (align === 'right') return ' text-right';
    return '';
  };

  return (
    <div className="space-y-3">
      {data.length > 0 && (
        <div className="flex justify-end gap-2 screen-only">
          <ExportTableButton tableId={tableId} filename={exportFilename || 'Export.xlsx'} />
          <PrintTableButton />
        </div>
      )}
      <div className={`overflow-x-auto border ${isEmerald ? 'border-emerald-300' : 'border-slate-300'} shadow-sm rounded-md cv-auto`}>
        <table id={tableId} style={minWidth ? { minWidth } : undefined} className={`w-full text-left border-collapse text-xs font-medium ${fixedLayout ? 'table-fixed' : ''}`}>
        <thead>
          <tr className={`${isEmerald ? 'bg-emerald-100/80 border-b border-emerald-300' : 'bg-slate-100 border-b border-slate-300'}`}>
            {columns.map((col, colIdx) => {
              const isLast = !actions && colIdx === columns.length - 1;
              const customHeaderClass = col.headerClassName ? ` ${col.headerClassName}` : '';
              const borderClass = isLast ? '' : (isEmerald ? ' border-r border-emerald-300' : ' border-r border-slate-300');
              const textColor = isEmerald ? 'text-emerald-950' : 'text-slate-700';
              const baseClass = `px-2 py-2 font-medium ${textColor}${borderClass}${getAlignClass(col.align)}${customHeaderClass}`;
              const colStyle: React.CSSProperties = {
                ...(col.width ? { width: col.width } : {}),
                ...(col.minWidth ? { minWidth: col.minWidth } : {}),
                ...(col.maxWidth ? { maxWidth: col.maxWidth } : {}),
              };

              if (col.sortable) {
                return (
                  <SortableHeader
                    key={col.key}
                    field={col.key}
                    label={col.label}
                    className={baseClass}
                    align={col.align}
                    style={colStyle}
                  />
                );
              }

              return (
                <th key={col.key} scope="col" className={baseClass} style={colStyle}>
                  {col.label}
                </th>
              );
            })}
            {actions && (
              <th scope="col" className={`px-2 py-2 font-medium ${isEmerald ? 'text-emerald-950' : 'text-slate-700'} text-right`}>
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className={`divide-y ${isEmerald ? 'divide-emerald-200' : 'divide-slate-200'}`}>
          {data.length > 0 ? (
            data.map((row, index) => {
              const rowBg = isEmerald
                ? (index % 2 === 0 ? 'bg-emerald-50/50' : 'bg-emerald-100/40')
                : (index % 2 === 0 ? 'bg-white' : 'bg-slate-50/50');
              const hoverBg = isEmerald ? 'hover:bg-emerald-100/80' : 'hover:bg-emerald-50/80';

              return (
                <tr key={(row._id as string | number | undefined) ?? index} className={`${rowBg} ${hoverBg} transition-colors`}>
                  {columns.map((col, colIdx) => {
                    const isLast = !actions && colIdx === columns.length - 1;
                    const borderClass = isLast ? '' : (isEmerald ? ' border-r border-emerald-200' : ' border-r border-slate-200');
                    const textClass = isEmerald ? 'text-emerald-950' : 'text-slate-800';
                    const customCellClass = typeof col.cellClassName === 'function'
                      ? ` ${col.cellClassName(row, index)}`
                      : (col.cellClassName ? ` ${col.cellClassName}` : '');
                    const cellClass = `px-2 py-1.5 ${textClass}${borderClass}${getAlignClass(col.align)}${customCellClass}`;
                    const colStyle: React.CSSProperties = {
                      ...(col.width ? { width: col.width } : {}),
                      ...(col.minWidth ? { minWidth: col.minWidth } : {}),
                      ...(col.maxWidth ? { maxWidth: col.maxWidth } : {}),
                    };

                    const content = col.render
                      ? col.render(row, index)
                      : ((row[col.key] as React.ReactNode) ?? '-');

                    return (
                      <td key={col.key} data-label={col.label} className={cellClass} style={colStyle}>
                        {content}
                      </td>
                    );
                  })}
                  {actions && (
                    <td data-label="Actions" className="px-2 py-1.5 whitespace-nowrap text-right">
                      {actions(row, index)}
                    </td>
                  )}
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={totalColumns} className={`px-4 py-8 text-center ${isEmerald ? 'text-emerald-700 bg-emerald-50/30' : 'text-slate-500'}`}>
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
        {hasFooter && data.length > 0 && (
          <tfoot className={`font-bold border-t-2 ${isEmerald ? 'bg-emerald-100/90 text-emerald-950 border-emerald-300' : 'bg-slate-100 text-slate-900 border-slate-300'}`}>
            <tr>
              {columns.map((col, colIdx) => {
                const isLast = !actions && colIdx === columns.length - 1;
                const borderClass = isLast ? '' : (isEmerald ? ' border-r border-emerald-300' : ' border-r border-slate-300');
                const customFooterClass = col.footerClassName ? ` ${col.footerClassName}` : '';
                const footerClass = `px-2 py-2 ${borderClass}${getAlignClass(col.align)}${customFooterClass}`;
                const colStyle: React.CSSProperties = {
                  ...(col.width ? { width: col.width } : {}),
                  ...(col.minWidth ? { minWidth: col.minWidth } : {}),
                  ...(col.maxWidth ? { maxWidth: col.maxWidth } : {}),
                };
                
                const footerContent = typeof col.footer === 'function'
                  ? col.footer(data)
                  : (col.footer ?? '');

                return (
                  <td key={`footer-${col.key}`} className={footerClass} style={colStyle}>
                    {footerContent}
                  </td>
                );
              })}
              {actions && (
                <td className="px-3 py-2.5" />
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
    </div>
  );
}

export default memo(DataTableInner);
