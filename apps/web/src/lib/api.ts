export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

let unauthorizedHandler: ((reason?: string) => void) | null = null;

export function setUnauthorizedHandler(fn: (reason?: string) => void): void {
  unauthorizedHandler = fn;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await response.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!response.ok) {
    const code = typeof json.error === 'string' ? json.error : 'API_ERROR';
    const message =
      typeof json.message === 'string' ? json.message : 'Ocurrio un error al procesar la solicitud.';

    if (
      response.status === 401 &&
      path !== '/api/auth/login' &&
      path !== '/api/auth/me' &&
      path !== '/api/auth/session'
    ) {
      unauthorizedHandler?.(message);
    }

    throw new ApiError(response.status, code, message, json.details);
  }

  return json as T;
}
