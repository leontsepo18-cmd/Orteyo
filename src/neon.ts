/// <reference types="vite/client" />
import { createAuthClient } from "@neon/auth";
import { BetterAuthReactAdapter } from "@neon/auth/react/adapters";
import { createRealtimeClient } from "@neon/realtime/client";

const authUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;
const realtimeUrl = import.meta.env.VITE_NEON_REALTIME_URL as string | undefined;

export const authClient = authUrl
  ? createAuthClient(authUrl, {
      adapter: BetterAuthReactAdapter(),
    })
  : null;

export const realtimeClient = realtimeUrl
  ? createRealtimeClient({
      url: realtimeUrl,
    })
  : null;
