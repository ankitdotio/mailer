import { API_MODE } from "@/lib/api";
import { httpRecipientApi } from "./http";
import { demoRecipientApi } from "./demo";
import type { RecipientApi } from "./types";

export * from "./types";
export const recipientApi: RecipientApi = API_MODE === "demo" ? demoRecipientApi : httpRecipientApi;
