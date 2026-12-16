import type { SaveContentInput } from '@/lib/content-schema'
import { send } from '@/lib/api'
import type { EditorContent } from '@/server/content'

export const adminApi = {
  signIn: (password: string) => send<{ signedIn: true }>('POST', 'admin/session', { password }),
  signOut: () => send<{ signedIn: false }>('DELETE', 'admin/session'),
  save: (input: SaveContentInput) => send<EditorContent>('PUT', 'admin/content', input),
}
