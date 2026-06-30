export interface ApiResult<TData> {
  data: TData;
  requestId?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function parseJsonResponse<TData>(response: Response): Promise<ApiResult<TData>> {
  const requestId = response.headers.get("x-request-id") ?? undefined;

  if (!response.ok) {
    throw new ApiError(response.statusText || "Request failed", response.status, requestId);
  }

  const data = (await response.json()) as TData;
  return { data, requestId };
}
