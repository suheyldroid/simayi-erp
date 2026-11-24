import { createFileRoute } from '@tanstack/react-router'

/**
 * Branch mirror of the branch chooser. It exists so the closed
 * `OrganizationTarget` map has the same target in both scopes; the frame's
 * branch navigation links verified branches to their recipes instead.
 */
export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/settings/branch/'
)({})
