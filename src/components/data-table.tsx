import { ChevronRight } from 'lucide-react'
import { Fragment, useId, useState, type ReactNode } from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from '~/components/ui/table'
import { cn } from '~/lib/utils'

export interface DataTableColumn<T> {
  key: string
  header: string
  align?: 'left' | 'right'
  className?: string
  headerClassName?: string
  cell: (row: T, depth: number) => ReactNode
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowId,
  getRowLabel,
  getSubRows,
  expandMatches = false,
  emptyLabel = 'Aucune ligne à afficher',
  footer,
  className,
}: {
  caption: string
  columns: DataTableColumn<T>[]
  rows: T[]
  getRowId: (row: T) => string
  getRowLabel: (row: T) => string
  getSubRows?: (row: T) => T[]
  expandMatches?: boolean
  emptyLabel?: string
  /** One cell per column, aligned with `columns`. Hidden with the column on small screens. */
  footer?: ReactNode[]
  className?: string
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const captionId = useId()

  function toggle(id: string) {
    const update = expandMatches ? setCollapsed : setExpanded
    update((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function renderRows(row: T, depth: number, ancestry: string[]): ReactNode {
    const id = getRowId(row)
    const children = getSubRows?.(row) ?? []
    const hasChildren = children.length > 0
    const isExpanded = expandMatches ? !collapsed.has(id) : expanded.has(id)
    const rowKey = ancestry.length > 0 ? `${ancestry.join('/')}/${id}` : id

    return (
      <Fragment key={rowKey}>
        <TableRow
          className={cn(depth > 0 && 'bg-surface-raised', hasChildren && 'cursor-pointer')}
          onClick={
            hasChildren
              ? (event) => {
                  if (
                    (event.target as HTMLElement).closest('button,a,input,select') ||
                    window.getSelection()?.toString()
                  )
                    return
                  toggle(id)
                }
              : undefined
          }
        >
          {columns.map((column, index) => {
            const className = cn(
              column.align === 'right' && 'text-right',
              index === 0 && getSubRows && 'min-w-40 sm:min-w-52',
              column.className,
            )
            if (index === 0) {
              return (
                <TableRowHeader key={column.key} className={className}>
                  <div
                    className={cn(
                      'flex items-center gap-1.5',
                      ['', 'pl-1.5 sm:pl-4', 'pl-3 sm:pl-8', 'pl-5 sm:pl-12'][Math.min(depth, 3)],
                    )}
                  >
                    {hasChildren ? (
                      <button
                        type="button"
                        onClick={() => toggle(id)}
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? 'Replier' : 'Déplier'} ${getRowLabel(row)}`}
                        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring -ml-1 flex size-9 shrink-0 items-center justify-center rounded focus-visible:ring-2 focus-visible:outline-none sm:size-6"
                      >
                        <ChevronRight
                          className={cn('size-3.5 transition-transform', isExpanded && 'rotate-90')}
                          aria-hidden="true"
                        />
                      </button>
                    ) : getSubRows ? (
                      <span className="size-9 shrink-0 sm:size-6" aria-hidden="true" />
                    ) : null}
                    <div className="min-w-0 wrap-anywhere">{column.cell(row, depth)}</div>
                  </div>
                </TableRowHeader>
              )
            }
            return (
              <TableCell key={column.key} className={className}>
                {column.cell(row, depth)}
              </TableCell>
            )
          })}
        </TableRow>
        {hasChildren && isExpanded
          ? children.map((child) => renderRows(child, depth + 1, [...ancestry, id]))
          : null}
      </Fragment>
    )
  }

  return (
    <div className={className}>
      <p id={captionId} className="sr-only">
        {caption}
      </p>
      <Table scrollLabel={`${caption} — tableau défilable`} labelledBy={captionId}>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                key={column.key}
                scope="col"
                className={cn(column.align === 'right' && 'text-right', column.headerClassName)}
              >
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="text-muted-foreground h-20 text-center"
              >
                {emptyLabel}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => renderRows(row, 0, []))
          )}
        </TableBody>
        {footer && rows.length > 0 ? (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              {footer.map((cell, index) => {
                const column = columns[index]
                if (!column) return null
                const className = cn(
                  column.align === 'right' && 'text-right',
                  column.className,
                  'font-medium',
                )
                if (index === 0) {
                  return (
                    <TableRowHeader key={column.key} className={className}>
                      {cell}
                    </TableRowHeader>
                  )
                }
                return (
                  <TableCell key={column.key} className={className}>
                    {cell}
                  </TableCell>
                )
              })}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  )
}
