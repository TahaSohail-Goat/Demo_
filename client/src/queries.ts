import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Board } from '../../shared/types.ts';
import { api } from './api.ts';
import { useToast } from './ui/toast.ts';

export const useBoard = () =>
  useQuery({ queryKey: ['board'], queryFn: api.board, refetchInterval: 30_000 });

export const useClinic = (id: string) =>
  useQuery({ queryKey: ['clinic', id], queryFn: () => api.clinic(id) });

/**
 * A write, after which everything on screen is re-read: one clinic's change can move the board,
 * the panel, and every rep's load. Failures surface as a toast.
 */
export function useWrite<Input, Output>(write: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: write,
    onError: (error) => toast(error.message, 'error'),
    onSettled: () => client.invalidateQueries(),
  });
}

/** Moves a tile at once, and puts it back if the server refuses. */
export function useMoveClinic() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ id, stage }: { id: string; stage: number }) => api.move(id, stage),
    onMutate: async ({ id, stage }) => {
      await client.cancelQueries({ queryKey: ['board'] });
      const before = client.getQueryData<Board>(['board']);
      if (before) {
        client.setQueryData<Board>(['board'], {
          ...before,
          // Columns run oldest first, so a clock that just restarted goes to the end.
          clinics: before.clinics
            .map((c) => (c.id === id ? { ...c, stage, days: 0 } : c))
            .sort((a, b) => Number(a.id === id) - Number(b.id === id)),
        });
      }
      return { before };
    },
    onError: (error, _input, context) => {
      if (context?.before) client.setQueryData(['board'], context.before);
      toast(error.message, 'error');
    },
    onSettled: () => client.invalidateQueries(),
  });
}
