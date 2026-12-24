import { env } from '../../config/env';
import { ApiError } from '../../utils/api-error';

export type MetaGraphErrorPayload = {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
};

type GraphPaginatedResponse<T> = {
  data?: T[];
  paging?: { next?: string };
  error?: MetaGraphErrorPayload;
};

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const RATE_LIMIT_ERROR_CODES = new Set([4, 17, 32, 613, 80004]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeMetaError(error: MetaGraphErrorPayload | undefined, fallback: string): ApiError {
  const code = error?.code;
  const subcode = error?.error_subcode;
  const message = error?.message ? error.message.slice(0, 300) : fallback;

  if (code === 190) {
    return new ApiError(
      401,
      `Meta access token is expired or revoked (${message}). Reconnect your Meta Business account.`,
      'META_TOKEN_EXPIRED',
    );
  }
  if (code === 10 || code === 200) {
    return new ApiError(
      403,
      `Meta permission denied (${message}). Verify that the required permission is granted.`,
      'META_PERMISSION_DENIED',
    );
  }
  if (code !== undefined && RATE_LIMIT_ERROR_CODES.has(code)) {
    return new ApiError(
      429,
      `Meta Graph API rate limit reached (${message}). Please retry shortly.`,
      'META_RATE_LIMITED',
    );
  }

  const suffix = [
    typeof code === 'number' ? `code ${code}` : undefined,
    typeof subcode === 'number' ? `subcode ${subcode}` : undefined,
  ]
    .filter(Boolean)
    .join(', ');

  return new ApiError(502, suffix ? `${message} (${suffix})` : message, 'META_GRAPH_API_ERROR');
}

export class MetaGraphClient {
  get apiVersion(): string {
    return env.META_GRAPH_API_VERSION;
  }

  buildUrl(path: string, params?: Record<string, string | undefined>): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`https://graph.facebook.com/${this.apiVersion}${cleanPath}`);
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== '') {
          url.searchParams.set(key, value);
        }
      }
    }
    return url.toString();
  }

  async request<T>(
    url: string,
    options: { accessToken?: string; method?: 'GET' | 'POST' | 'DELETE'; maxRetries?: number } = {},
  ): Promise<T> {
    const { accessToken, method = 'GET', maxRetries = 2 } = options;
    let attempt = 0;

    while (true) {
      try {
        const headers: Record<string, string> = { accept: 'application/json' };
        if (accessToken) {
          headers.authorization = `Bearer ${accessToken}`;
        }
        const response = await fetch(url, {
          method,
          headers,
          signal: AbortSignal.timeout(12_000),
        });

        const payload = (await response.json().catch(() => ({}))) as T & { error?: MetaGraphErrorPayload };
        if (response.ok) {
          return payload;
        }

        const isRateLimited =
          response.status === 429 ||
          (payload.error?.code !== undefined && RATE_LIMIT_ERROR_CODES.has(payload.error.code));
        if ((RETRYABLE_HTTP_STATUSES.has(response.status) || isRateLimited) && attempt < maxRetries) {
          attempt += 1;
          await delay(400 * 2 ** attempt);
          continue;
        }

        throw sanitizeMetaError(payload.error, `Meta Graph API request failed with HTTP ${response.status}`);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (attempt < maxRetries) {
          attempt += 1;
          await delay(400 * 2 ** attempt);
          continue;
        }
        throw new ApiError(502, 'Unable to reach Meta Graph API. Check network connectivity and try again.', 'META_NETWORK_ERROR');
      }
    }
  }

  async get<T>(path: string, accessToken: string, params?: Record<string, string | undefined>): Promise<T> {
    return this.request<T>(this.buildUrl(path, params), { accessToken, method: 'GET' });
  }

  async getAllPages<T>(
    path: string,
    accessToken: string,
    params?: Record<string, string | undefined>,
    maxPages = 10,
  ): Promise<T[]> {
    const items: T[] = [];
    let nextUrl: string | undefined = this.buildUrl(path, params);
    let page = 0;

    while (nextUrl && page < maxPages) {
      const response: GraphPaginatedResponse<T> = await this.request<GraphPaginatedResponse<T>>(nextUrl, {
        accessToken,
        method: 'GET',
      });
      if (Array.isArray(response.data)) {
        items.push(...response.data);
      }
      nextUrl = response.paging?.next;
      page += 1;
    }

    return items;
  }
}

export const metaGraphClient = new MetaGraphClient();
