import { t } from '@/lib/i18n'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { OrdersDirectory } from './components/orders-directory'

export function PurchasingPage() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-8'>
        <OrdersDirectory title={t('operations:purchasing.index.title')} />
      </Main>
    </>
  )
}
