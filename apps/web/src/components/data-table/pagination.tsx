import { useEffect } from 'react'
import { ChevronLeftIcon } from '@animateicons/react/lucide/chevron-left-icon'
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon'
import { t } from '@/lib/i18n'
import { cn, getPageWindow } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import styles from './sortable-data-table.module.css'

export type TablePaginationProps = {
  pageIndex: number
  pageSize: number
  total: number
  loading?: boolean
  onPageChange: (pageIndex: number) => void
  onPageSizeChange: (pageSize: number) => void
  className?: string
}

// eslint-disable-next-line react-refresh/only-export-components
export const PAGE_SIZES = [10, 20, 50, 100] as const

/*
 * Contract: the number group is at most three buttons wide (`getPageWindow`), and an
 * empty source still renders page 1 — disabled — so the arrow/number group never
 * collapses. Page size stays usable on an empty list and resets the page to 0.
 */
export function TablePagination({
  pageIndex,
  pageSize,
  total,
  loading = false,
  onPageChange,
  onPageSizeChange,
  className,
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(pageIndex + 1, totalPages)
  const pages = getPageWindow(current, totalPages)

  // Keep the page inside the result set when the source shrinks under it.
  useEffect(() => {
    if (total > 0 && pageIndex > totalPages - 1) onPageChange(totalPages - 1)
    else if (total === 0 && pageIndex > 0) onPageChange(0)
  }, [onPageChange, pageIndex, total, totalPages])

  return (
    <div className={cn(styles.pagination, className)}>
      <Select
        value={String(pageSize)}
        onValueChange={(value) => {
          onPageSizeChange(Number(value))
          onPageChange(0)
        }}
      >
        <SelectTrigger size='sm' aria-label={t('common:table.perPage')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PAGE_SIZES.map((size) => (
            <SelectItem key={size} value={String(size)}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <nav
        className={styles.pager}
        aria-label={t('common:table.pageOf', {
          page: current,
          total: totalPages,
        })}
      >
        <Button
          type='button'
          variant='outline'
          size='icon'
          aria-label={t('common:table.previousPage')}
          disabled={loading || current <= 1}
          onClick={() => onPageChange(Math.max(0, current - 2))}
        >
          <ChevronLeftIcon size={16} aria-hidden='true' />
        </Button>
        <div className={styles.pages}>
          {pages.map((page) => (
            <Button
              key={page}
              type='button'
              variant={page === current ? 'default' : 'ghost'}
              size='icon'
              className='tabular-nums'
              aria-label={t('common:table.goToPage', { page })}
              aria-current={page === current ? 'page' : undefined}
              disabled={loading || total === 0}
              onClick={() => onPageChange(page - 1)}
            >
              {page}
            </Button>
          ))}
        </div>
        <Button
          type='button'
          variant='outline'
          size='icon'
          aria-label={t('common:table.nextPage')}
          disabled={loading || current >= totalPages || total === 0}
          onClick={() => onPageChange(current)}
        >
          <ChevronRightIcon size={16} aria-hidden='true' />
        </Button>
      </nav>
    </div>
  )
}
