export type ChangeStatus = "same" | "new" | "changed" | "removed";
export function diffIntake(input: {
  fields: { field: string; label: string; value: string }[];
  history: { seq: number; kind: string; field: string; old: string; new: string }[];
  photos: { id: string; round: number; removed_at: number | null }[];
  reviewedSeq: number;
}): {
  fields: { field: string; label: string; value: string; old: string; status: ChangeStatus }[];
  photos: { id: string; round: number; status: ChangeStatus; gone: boolean }[];
};
