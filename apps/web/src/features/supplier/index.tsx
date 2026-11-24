import { t } from '@/lib/i18n'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { SupplierDirectory } from './components/supplier-directory'

export function Suppliers() {
  return (
    <>
      <Header fixed>
        <ProfileDropdown />
      </Header>
      <Main className='space-y-6'>
        <div>
          <h1 className='text-2xl font-bold'>
            {t('operations:supplier.index.title')}
          </h1>
        </div>
        <SupplierDirectory />
      </Main>
    </>
  )
}
