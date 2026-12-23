export type RecoveryKind = "network" | "server" | "application";

export function errorKind(error: unknown): RecoveryKind {
  if (!error || typeof error !== "object") return "application";
  const value = error as {
    message?: unknown;
    name?: unknown;
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };
  const status = value.status ?? value.statusCode;
  if (typeof status === "number" && status >= 500 && status < 600)
    return "server";
  const message = typeof value.message === "string" ? value.message : "";
  if (
    value.name === "NetworkError" ||
    value.code === "ERR_NETWORK" ||
    /^(failed to fetch|fetch failed|network request failed|load failed|networkerror when attempting to fetch resource\.?)(?:\s|$)/i.test(
      message,
    )
  )
    return "network";
  return "application";
}

export function canRetryAutomatically(pathname: string): boolean {
  return !/\/(checkout|payment|orders?|cart)(\/|$)/i.test(pathname);
}
