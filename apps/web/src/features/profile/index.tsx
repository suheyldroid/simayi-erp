import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { sessionQuery, type SessionUser } from '@/lib/auth'
import { locale, t } from '@/lib/i18n'
import { imageUrl } from '@/lib/image-url'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import {
  PageErrorState,
  PageHeader,
  SectionCard,
} from '@/components/layout/page-primitives'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { avatarReferencePrefix } from './avatar-api'
import { ProfileForm } from './profile-form'

/**
 * Standalone personal profile page. It reads only the native account session,
 * so it works for any signed-in user without an active organization or
 * platform role. It has its own `Header`/`Main` and is not part of the settings
 * frame.
 */
export function ProfilePage() {
  const session = useQuery(sessionQuery)
  const user = session.data?.user

  return (
    <>
      <Header fixed>
        <Search className='me-auto' />
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <PageHeader
          title={t('global:settings.profile.title')}
          description={t('global:settings.profile.description')}
        />
        <div className='max-w-2xl space-y-4'>
          {session.isPending ? (
            <p role='status' className='text-sm text-muted-foreground'>
              {t('global:settings.profile.loading')}
            </p>
          ) : null}
          {session.isError ? (
            <PageErrorState
              message={t('global:settings.profile.loadFailed')}
              retryLabel={t('global:shared.retry')}
              onRetry={() => void session.refetch()}
            />
          ) : null}
          {session.isSuccess && user == null ? (
            <PageErrorState
              message={t('global:settings.profile.sessionUnavailable')}
            />
          ) : null}
          {session.isSuccess && user ? (
            // Remount on the account identity boundary so a pending edit can
            // never carry over to another signed-in user.
            <ProfileSummary key={user.id} user={user} />
          ) : null}
        </div>
      </Main>
    </>
  )
}

function ProfileSummary({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const image = user.image ?? null
  const initials = user.name.trim().slice(0, 2).toLocaleUpperCase(locale) || 'U'

  function changeOpen(next: boolean) {
    // A native update cannot be cancelled once sent; keep the Sheet mounted
    // until it settles and retry state is available.
    if (!next && pending) return
    setOpen(next)
  }

  return (
    <>
      <SectionCard>
        <div className='flex flex-wrap items-center gap-5'>
          <Avatar className='size-16 border border-border-subtle'>
            <AvatarImage
              src={image ? imageUrl(image) : undefined}
              alt=''
              crossOrigin={
                image?.startsWith(avatarReferencePrefix)
                  ? 'use-credentials'
                  : undefined
              }
            />
            <AvatarFallback className='text-sm font-medium'>
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className='min-w-0 flex-1 space-y-1'>
            <p className='text-base font-medium break-all text-foreground'>
              {user.name}
            </p>
            <p className='text-sm break-all text-muted-foreground'>
              {user.email}
            </p>
          </div>
          <Button
            variant='outline'
            className='w-full sm:w-auto'
            onClick={() => setOpen(true)}
          >
            {t('global:settings.profile.editTrigger')}
          </Button>
        </div>
        <p className='border-t border-border-subtle pt-4 text-sm text-muted-foreground'>
          {t('global:settings.profile.emailReadOnly')}
        </p>
      </SectionCard>

      <Sheet open={open} onOpenChange={changeOpen}>
        <SheetContent
          className='flex w-full flex-col gap-0 sm:max-w-md'
          onEscapeKeyDown={(event) => {
            if (pending) event.preventDefault()
          }}
          onInteractOutside={(event) => {
            if (pending) event.preventDefault()
          }}
        >
          <SheetHeader>
            <SheetTitle>{t('global:settings.profile.sheetTitle')}</SheetTitle>
            <SheetDescription>
              {t('global:settings.profile.sheetDescription', {
                email: user.email,
              })}
            </SheetDescription>
          </SheetHeader>
          {open ? (
            <ProfileForm
              key={`${user.id}:${open}`}
              user={user}
              onSaved={() => setOpen(false)}
              onCancel={() => setOpen(false)}
              onPendingChange={setPending}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
