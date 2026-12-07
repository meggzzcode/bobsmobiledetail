import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getOwnerQuotes, QuoteApiError } from "@/features/quote/owner-quote";
import type { OwnerQuoteView, QuoteDraftInput } from "@/shared/quote";
import { AuthError } from "./source";

const keyOf = (id: string) => ["owner", "quote", id] as const;

/**
 * The saved quote + immutable website estimate for one inquiry (owner only, in memory only).
 * Communicating also refreshes the inquiry lists because the Worker may move the status to "quoted".
 */
export function useOwnerQuote(id: string, enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: keyOf(id),
    queryFn: () => getOwnerQuotes().get(id),
    enabled: enabled && !!id,
    retry: (n, e) => !(e instanceof AuthError) && !(e instanceof QuoteApiError) && n < 1,
    gcTime: 60_000,
  });
  const afterWrite = (v: OwnerQuoteView) => {
    qc.setQueryData(keyOf(id), v);
  };
  const refreshInquiry = () => {
    void qc.invalidateQueries({ queryKey: ["owner", "inquiry", id] });
    void qc.invalidateQueries({ queryKey: ["owner", "search"] });
    void qc.invalidateQueries({ queryKey: ["owner", "inquiries"] });
  };
  const save = useMutation({
    mutationFn: (d: Partial<QuoteDraftInput>) => getOwnerQuotes().save(id, d),
    onSuccess: afterWrite,
  });
  const communicate = useMutation({
    mutationFn: () => getOwnerQuotes().communicate(id),
    onSuccess: (v) => {
      afterWrite(v);
      refreshInquiry();
    },
  });
  return {
    state: (q.isError ? "error" : q.data ? "ready" : "loading") as "loading" | "ready" | "error",
    view: q.data ?? null,
    reload: () => void q.refetch(),
    save: save.mutateAsync,
    saving: save.isPending,
    saveError: save.error,
    communicate: communicate.mutateAsync,
    communicating: communicate.isPending,
    communicateError: communicate.error,
    reset: () => {
      save.reset();
      communicate.reset();
    },
  };
}
