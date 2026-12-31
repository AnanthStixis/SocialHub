import axios from "axios";
import { useAuthStore } from "@/store/auth";
import { busyLabel, useBusy } from "@/lib/busy";

export const api = axios.create({ baseURL: "/api" });

// Show the loading overlay for every action (and for any read that asks with `overlay`).
declare module "axios" {
  interface AxiosRequestConfig {
    overlay?: string;
    retried?: boolean; // already re-sent with a renewed session
  }
}

function settle(config?: { overlay?: string; method?: string; url?: string }) {
  if (config && (config.overlay ?? busyLabel(config.method, config.url))) useBusy.getState().stop();
}

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  const label = config.overlay ?? busyLabel(config.method, config.url);
  if (label) useBusy.getState().start(label);
  return config;
});

api.interceptors.response.use(
  (response) => {
    settle(response.config);
    return response;
  },
  async (error) => {
    const config = error.config;
    settle(config);
    if (error.response?.status !== 401) return Promise.reject(error);

    // An expired session is renewed and the request sent again; only if that isn't possible, sign out.
    const sent = String(config?.headers?.Authorization ?? "").replace("Bearer ", "");
    if (sent && !config.retried) {
      try {
        if (await renewSession(sent)) return api({ ...config, retried: true });
      } catch (renewError) {
        // A network or server hiccup is not a reason to sign out; the next request tries again.
        const status = axios.isAxiosError(renewError) ? renewError.response?.status : undefined;
        if (status !== 401 && status !== 403) return Promise.reject(error);
      }
    }
    useAuthStore.getState().logout();
    return Promise.reject(error);
  }
);

let renewing: Promise<boolean> | null = null;

/** Swaps the refresh token for a new pair. Requests that fail together share one attempt, and
 * so do open tabs: a refresh token works only once. */
function renewSession(expired: string): Promise<boolean> {
  const run = async () => {
    await useAuthStore.persist.rehydrate(); // another tab may have renewed already
    const { accessToken, refreshToken, user } = useAuthStore.getState();
    if (accessToken && accessToken !== expired) return true;
    if (!refreshToken || !user) return false;
    const { data } = await axios.post("/api/auth/refresh", { refresh_token: refreshToken });
    useAuthStore.getState().setSession(data.access_token, data.refresh_token, user);
    return true;
  };
  renewing ??= Promise.resolve(navigator.locks ? navigator.locks.request("smhub-renew", run) : run()).finally(() => {
    renewing = null;
  });
  return renewing;
}
