import { createFileRoute, redirect } from '@tanstack/react-router'

/**
 * Branch settings root. Recipe activation and customization are the branch
 * settings surface, so the root opens them instead of company administration
 * mirrored under a branch path.
 */
export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/b/$branchUuid/settings/'
)({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: '/o/$organizationSlug/b/$branchUuid/settings/recipes',
      params: {
        organizationSlug: params.organizationSlug,
        branchUuid: params.branchUuid,
      },
      replace: true,
    })
  },
})
