import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';

export const ME_KEY = ['me'] as const;

/** The signed-in user, from `GET /me`. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      const { data, response } = await api.GET('/me');
      if (!data) throw new Error(`GET /me answered ${response.status}`);
      return data;
    },
    // A verification done in another tab or by the email link shows up on return (ACC-06, LIB-01).
    refetchOnWindowFocus: (query) => query.state.data?.emailVerified === false,
  });
}
