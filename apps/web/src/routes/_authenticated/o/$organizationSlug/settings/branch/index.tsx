import { createFileRoute } from '@tanstack/react-router'

/**
 * Company-scoped branch chooser. The verified company slug is in the path;
 * the branch is selected only from the visible list, never from a query value.
 */
export const Route = createFileRoute(
  '/_authenticated/o/$organizationSlug/settings/branch/'
)({})
