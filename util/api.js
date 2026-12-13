import axios from "axios";
import { API_URL } from "../constants/config";
import { getInstallId } from "./database";

// code: "network" | "timeout" | "cancelled" | "not-configured" | "rate-limited" | "no-recipe" | "fetch-blocked" | "needs-caption" | "bad-request" | "bad-file" | "text-too-long" | "too-large" | "failed"
export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// POST JSON to the FoodFolio API and map failures to ApiError codes.
// `signal` (an AbortSignal) lets the caller cancel a running request.
export async function apiPost(path, body, { signal } = {}) {
  if (!API_URL) throw new ApiError("not-configured", "EXPO_PUBLIC_API_URL is not set");
  try {
    const { data } = await axios.post(`${API_URL}${path}`, body, {
      headers: { "X-Install-Id": await getInstallId() },
      timeout: 28000,
      signal,
    });
    return data;
  } catch (e) {
    if (axios.isCancel(e)) throw new ApiError("cancelled", e.message);
    if (e.code === "ECONNABORTED" || e.code === "ETIMEDOUT") throw new ApiError("timeout", e.message);
    const code = e.response?.data?.error?.code;
    if (code === "not_a_recipe") throw new ApiError("no-recipe", code);
    if (code === "caption_needed") throw new ApiError("needs-caption", code);
    if (code === "fetch_failed") throw new ApiError("fetch-blocked", code);
    if (code === "bad_request") throw new ApiError("bad-request", e.response?.data?.error?.message);
    if (code === "too_large" || e.response?.status === 413) throw new ApiError("too-large", code);
    if (code === "rate_limited" || e.response?.status === 429) {
      throw new ApiError("rate-limited", code);
    }
    throw new ApiError(e.response ? "failed" : "network", e.message);
  }
}
