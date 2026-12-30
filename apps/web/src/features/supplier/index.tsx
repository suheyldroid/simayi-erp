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
      <Main className='space-y-8'>
        <SupplierDirectory />
      </Main>
    </>
  )
}
