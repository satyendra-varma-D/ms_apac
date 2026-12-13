import { getSessionUser } from '@/lib/auth'
import { emptyWorkspace } from '@/lib/bizops'
import { loadWorkspace, scopeWorkspace } from './actions'
import Portal from './portal'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const user = await getSessionUser()
  const initialWorkspace = user
    ? await scopeWorkspace(await loadWorkspace(), user.profile)
    : emptyWorkspace

  return <Portal initialUser={user} initialWorkspace={initialWorkspace} />
}
