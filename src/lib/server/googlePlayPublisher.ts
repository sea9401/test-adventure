import "server-only";

// Android Publisher API v3 중 인앱 상품 결제에 필요한 네 가지 호출만 감싼다.
// https://developers.google.com/android-publisher/api-ref/rest/v3
const PUBLISHER_ORIGIN = "https://androidpublisher.googleapis.com";

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

/**
 * `ambiguous`는 결과를 알 수 없는 실패(네트워크·5xx·429·해석 불가)다.
 * 이 경우 지급도 거부도 확정하지 말고 나중에 다시 확인한다.
 */
export class GooglePlayApiError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly ambiguous: boolean;

  constructor(args: {
    code: string;
    message: string;
    status?: number | null;
    ambiguous?: boolean;
  }) {
    super(args.message);
    this.name = "GooglePlayApiError";
    this.code = args.code;
    this.status = args.status ?? null;
    this.ambiguous = args.ambiguous ?? false;
  }
}

export function isAmbiguousGoogleStatus(status: number) {
  return status === 429 || status >= 500;
}

/** purchaseState: 0 구매 완료, 1 취소, 2 대기. consumptionState: 0 미소비, 1 소비. */
export type GooglePlayProductPurchase = {
  purchaseState: 0 | 1 | 2;
  consumptionState: 0 | 1;
  orderId: string | null;
  /** 0이면 라이선스 테스터의 테스트 구매. 일반 결제에는 값이 없다. */
  purchaseType: number | null;
  productId: string | null;
  quantity: number;
  purchaseTimeMillis: number | null;
};

export type GooglePlayVoidedPurchase = {
  purchaseToken: string;
  orderId: string | null;
  voidedTimeMillis: number | null;
};

function invalidResponse(status: number | null = null) {
  return new GooglePlayApiError({
    code: "INVALID_RESPONSE",
    message: "Google Play 응답을 해석할 수 없습니다.",
    status,
    ambiguous: true,
  });
}

function millis(value: unknown): number | null {
  const parsed = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizePurchase(body: unknown): GooglePlayProductPurchase {
  if (!body || typeof body !== "object") throw invalidResponse();
  const raw = body as Record<string, unknown>;
  const purchaseState = raw.purchaseState;
  const consumptionState = raw.consumptionState ?? 0;
  if (
    (purchaseState !== 0 && purchaseState !== 1 && purchaseState !== 2) ||
    (consumptionState !== 0 && consumptionState !== 1)
  ) {
    throw invalidResponse();
  }
  const quantity = raw.quantity === undefined ? 1 : raw.quantity;
  if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1) {
    throw invalidResponse();
  }
  return {
    purchaseState,
    consumptionState,
    orderId: typeof raw.orderId === "string" && raw.orderId ? raw.orderId : null,
    purchaseType: typeof raw.purchaseType === "number" ? raw.purchaseType : null,
    productId: typeof raw.productId === "string" && raw.productId ? raw.productId : null,
    quantity,
    purchaseTimeMillis: millis(raw.purchaseTimeMillis),
  };
}

export function createGooglePlayPublisherClient(options: {
  packageName: string;
  getAccessToken: () => Promise<string>;
  fetchImpl?: FetchLike;
}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = `${PUBLISHER_ORIGIN}/androidpublisher/v3/applications/${encodeURIComponent(options.packageName)}`;

  async function request(path: string, method: "GET" | "POST"): Promise<unknown> {
    const accessToken = await options.getAccessToken();
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        cache: "no-store",
      });
    } catch (error) {
      throw new GooglePlayApiError({
        code: "NETWORK_ERROR",
        message: error instanceof Error ? error.message : "Google Play 연결 실패",
        ambiguous: true,
      });
    }

    const text = await response.text().catch(() => "");
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        if (response.ok) throw invalidResponse(response.status);
      }
    }
    if (!response.ok) {
      const detail =
        body && typeof body === "object"
          ? ((body as { error?: unknown }).error as Record<string, unknown> | undefined)
          : undefined;
      throw new GooglePlayApiError({
        code: typeof detail?.status === "string" ? detail.status : `HTTP_${response.status}`,
        message:
          typeof detail?.message === "string" ? detail.message : "Google Play 요청 실패",
        status: response.status,
        ambiguous: isAmbiguousGoogleStatus(response.status),
      });
    }
    return body;
  }

  function purchasePath(sku: string, purchaseToken: string) {
    return `/purchases/products/${encodeURIComponent(sku)}/tokens/${encodeURIComponent(purchaseToken)}`;
  }

  return {
    async getProductPurchase(sku: string, purchaseToken: string) {
      return normalizePurchase(await request(purchasePath(sku, purchaseToken), "GET"));
    },

    /** 소비는 확인 처리(acknowledge)를 겸한다. 3일 안에 하지 않으면 Google이 자동 환불한다. */
    async consumeProductPurchase(sku: string, purchaseToken: string): Promise<void> {
      await request(`${purchasePath(sku, purchaseToken)}:consume`, "POST");
    },

    /** 환불·취소·차지백된 인앱 상품 구매. startTime은 30일보다 오래될 수 없다. */
    async listVoidedPurchases(input: {
      startTimeMillis: number;
      pageToken?: string | null;
    }): Promise<{ purchases: GooglePlayVoidedPurchase[]; nextPageToken: string | null }> {
      const query = new URLSearchParams({
        startTime: String(input.startTimeMillis),
        type: "0",
      });
      if (input.pageToken) query.set("token", input.pageToken);
      const body = await request(`/purchases/voidedpurchases?${query}`, "GET");
      const raw = (body && typeof body === "object" ? body : {}) as {
        voidedPurchases?: unknown;
        tokenPagination?: { nextPageToken?: unknown };
      };
      const purchases = (Array.isArray(raw.voidedPurchases) ? raw.voidedPurchases : [])
        .map((entry): GooglePlayVoidedPurchase | null => {
          if (!entry || typeof entry !== "object") return null;
          const item = entry as Record<string, unknown>;
          if (typeof item.purchaseToken !== "string" || !item.purchaseToken) return null;
          return {
            purchaseToken: item.purchaseToken,
            orderId: typeof item.orderId === "string" && item.orderId ? item.orderId : null,
            voidedTimeMillis: millis(item.voidedTimeMillis),
          };
        })
        .filter((item) => item !== null);
      const next = raw.tokenPagination?.nextPageToken;
      return {
        purchases,
        nextPageToken: typeof next === "string" && next ? next : null,
      };
    },

    /** 주문 전액 환불. 금액 부분 환불은 API가 지원하지 않아 Play Console에서 한다. */
    async refundOrder(providerOrderId: string): Promise<void> {
      await request(`/orders/${encodeURIComponent(providerOrderId)}:refund?revoke=true`, "POST");
    },
  };
}

export type GooglePlayPublisherClient = ReturnType<typeof createGooglePlayPublisherClient>;
