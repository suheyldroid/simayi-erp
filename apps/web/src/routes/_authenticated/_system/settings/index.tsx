import { createFileRoute, redirect } from '@tanstack/react-router'
import { isAdministrator, sessionQuery } from '@/lib/auth'

/**
 * Settings landing. The system category is the default for platform
 * administrators; every other account lands on the visible company chooser.
 * The company and branch choosers are real routes (`/settings/company`,
 * `/settings/branch`), so no query parameter selects a category or tenant.
 */
export const Route = createFileRoute('/_authenticated/_system/settings/')({
  beforeLoad: async ({ context }) => {
    const session = await context.queryClient.fetchQuery(sessionQuery)
    if (isAdministrator(session?.user)) {
      throw redirect({ to: '/settings/system/users', replace: true })
    }
    throw redirect({ to: '/settings/company', replace: true })
  },
})
