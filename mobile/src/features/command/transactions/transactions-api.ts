/** Every school's fee payments, for Maple's platform admins (GET /api/v1/command/transactions/). */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';

export function useCommandTransactions() {
  return useQuery({
    queryKey: ['command', 'transactions'],
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/transactions/');
      if (error || !data) throw new Error('Could not load payment transactions.');
      return data;
    },
  });
}
