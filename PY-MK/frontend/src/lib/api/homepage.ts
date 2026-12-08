import { request, requestBlob, requestPublic } from "./client";

export type Theme = "light" | "dark";
export type Slot = `${Theme}-${"image" | "video"}`;
export type Highlight = {
  title: string;
  slug: string;
  summary: string | null;
  media: Partial<Record<Slot, string>>;
};
export type ManagedHighlight = Highlight & {
  id: number;
  active: boolean;
  is_public: boolean;
  position: number | null;
};

const root = "/services/homepage";
const managed = root + "/manage";
const mediaPath = (id: number, slot: Slot) => `${managed}/${id}/media/${slot}`;

export const getHighlights = () => requestPublic<Highlight[]>(root);
export const getManagedHighlights = () => request<ManagedHighlight[]>(managed);
export const saveHighlights = ({ ids, expected }: { ids: number[]; expected: number[] }) =>
  request<ManagedHighlight[]>(managed, {
    method: "PUT", body: JSON.stringify({ service_ids: ids, expected_service_ids: expected }),
});
export const previewMedia = (id: number, slot: Slot) => requestBlob(mediaPath(id, slot));
export function updateMedia(id: number, slot: Slot, file?: File) {
  if (!file) return request<ManagedHighlight>(mediaPath(id, slot), { method: "DELETE" });
  const body = new FormData();
  body.append("file", file);
  return request<ManagedHighlight>(mediaPath(id, slot), { method: "POST", body });
}
