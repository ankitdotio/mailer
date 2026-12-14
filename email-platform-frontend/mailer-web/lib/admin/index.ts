import { API_MODE } from "@/lib/api/mode";
import { httpAdminApi, type AdminApi } from "./api";
import { demoAdminApi } from "./demo";

export * from "./types";
export type { AdminApi } from "./api";
export { ADMIN_SESSION_EXPIRED } from "./api";

/** Demo transport only when NEXT_PUBLIC_API_MODE=demo; the console labels it everywhere. */
export const adminApi: AdminApi = API_MODE === "demo" ? demoAdminApi : httpAdminApi;
