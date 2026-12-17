import { api } from '@/api/client';
import { forgetSession } from '@/store/auth';

/** Ends this session on the server, then forgets it here even if the server can't be reached. */
export async function signOut(everywhere = false) {
  await api.post(everywhere ? '/auth/logout-all' : '/auth/logout').catch(() => undefined);
  await forgetSession();
}
