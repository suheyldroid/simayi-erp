export type SettingsCategory = 'system' | 'company' | 'branch'

/**
 * Settings section relative to the route's `/settings` segment. The last
 * `/settings` segment is the route segment, so an organization slug that
 * happens to contain the word cannot shift the result.
 */
function settingsSection(pathname: string) {
  const marker = '/settings'
  const index = pathname.lastIndexOf(marker)
  if (index === -1) return ''
  return pathname.slice(index + marker.length).replace(/\/+$/, '')
}

/**
 * Which settings category the current verified path belongs to.
 *
 * Branch-owned surfaces are the branch settings root, the branch chooser,
 * branch recipes and the details of the branch that the path verified. A
 * branch-mirrored detail for another branch is company branch management, so
 * it stays Company. The branch mirror also carries shared company pages
 * (items, categories, branch directory, company manage/members/teams) because
 * existing workspace links reach them; those stay Company so the tab and its
 * navigation describe the content truthfully. Selection never comes from a
 * query parameter.
 */
export function settingsCategory(
  pathname: string,
  branchUuid: string | null
): SettingsCategory {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (path === '/settings/system' || path.startsWith('/settings/system/'))
    return 'system'

  const section = settingsSection(path)
  if (branchUuid !== null) {
    if (section === '') return 'branch'
    if (section === '/branch') return 'branch'
    if (section === '/recipes' || section.startsWith('/recipes/'))
      return 'branch'
    if (section.startsWith('/branches/')) {
      const detailUuid = section.slice('/branches/'.length)
      return detailUuid === branchUuid ? 'branch' : 'company'
    }
    return 'company'
  }

  if (path === '/settings/branch' || path.endsWith('/settings/branch'))
    return 'branch'
  return 'company'
}
