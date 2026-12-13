import "server-only";

import { createGooglePlayAccessTokenProvider } from "./googlePlayAuth";
import type { GooglePlayBillingConfig } from "./googlePlayConfig";
import {
  createGooglePlayPublisherClient,
  type GooglePlayPublisherClient,
} from "./googlePlayPublisher";

let cached: { key: string; client: GooglePlayPublisherClient } | null = null;

/** 액세스 토큰 캐시가 요청마다 버려지지 않도록 설정이 같으면 같은 클라이언트를 돌려준다. */
export function getGooglePlayPublisher(config: GooglePlayBillingConfig): GooglePlayPublisherClient {
  const key = `${config.packageName}\n${config.clientEmail}\n${config.privateKey}`;
  if (cached?.key !== key) {
    cached = {
      key,
      client: createGooglePlayPublisherClient({
        packageName: config.packageName,
        getAccessToken: createGooglePlayAccessTokenProvider({
          clientEmail: config.clientEmail,
          privateKey: config.privateKey,
        }),
      }),
    };
  }
  return cached.client;
}
