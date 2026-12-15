import { z } from "zod";
import { request } from "./client";

const path = "/quotes/review-policy";
const limit = z.string().regex(/^[0-9]{1,10}([.,][0-9]{1,2})?$/)
  .refine(value => /[1-9]/.test(value))
  .transform(value => {
    const [whole, fraction = ""] = value.replace(",", ".").split(".");
    return `${whole.replace(/^0+(?=\d)/, "")}.${fraction.padEnd(2, "0")}`;
  });

export const reviewPolicy = z.object({ PEN: limit.nullable(), USD: limit.nullable() });
export type ReviewPolicy = z.infer<typeof reviewPolicy>;

export async function getReviewPolicy(signal: AbortSignal) {
  const data = await request<unknown>(path, { signal, cache: "no-store" });
  return reviewPolicy.parse(data);
}

export async function updateReviewPolicy(policy: ReviewPolicy) {
  const data = await request<unknown>(path, {
    method: "PUT",
    body: JSON.stringify(reviewPolicy.parse(policy)),
  });
  return reviewPolicy.parse(data);
}
