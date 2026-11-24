import { createFileRoute } from '@tanstack/react-router'
import { OrganizationSettingsLayout } from '@/components/layout/organization-settings-layout'

/**
 * Branch settings shell. It reuses the shared settings frame, including the
 * company chooser; branch-specific entries appear only after this boundary
 * verified the branch.
 */
export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/settings'
)({
  component: OrganizationSettingsLayout,
})
