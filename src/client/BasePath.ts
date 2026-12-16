// Sub-path deployments (e.g. https://games.example.com/openfrontio/).
//
// The build's `base` (vite.config.ts, OPENFRONT_BASE_PATH) is the only input:
// it is "/" in dev and in every standard deployment, and then everything here
// is a no-op. When it is a sub-path, the client keeps its root-relative view
// of URLs ("/", "/w0/game/<id>") and this module translates at the edges:
//
// - history.pushState/replaceState get the prefix added to same-origin paths,
//   so the address bar stays inside the sub-path;
// - stripBasePath() turns location.pathname back into the root-relative form
//   the routers match against;
// - ClientEnv appends BASE_PATH to the same-origin game-server bases, so the
//   lobby/game sockets and /api calls go through the sub-path too.
//
// Imported first by Main.ts, so the history patch is in place before any
// module touches history.

/** "" for a root deployment, else the prefix without a trailing slash. */
export const BASE_PATH: string = (import.meta.env?.BASE_URL ?? "/").replace(
  /\/+$/,
  "",
);

function isUnderBase(pathname: string): boolean {
  return pathname === BASE_PATH || pathname.startsWith(`${BASE_PATH}/`);
}

/** Prefix a root-relative path ("/w0/game/x") with the deployment's base. */
export function withBasePath(path: string): string {
  if (BASE_PATH === "" || !path.startsWith("/") || path.startsWith("//")) {
    return path;
  }
  return isUnderBase(path) ? path : `${BASE_PATH}${path}`;
}

/** The root-relative form of a pathname served under the base. */
export function stripBasePath(pathname: string): string {
  if (BASE_PATH === "" || !isUnderBase(pathname)) return pathname;
  return pathname.slice(BASE_PATH.length) || "/";
}

function rebaseHistoryUrl(url: string | URL | null | undefined) {
  if (url === null || url === undefined || BASE_PATH === "") return url;
  const raw = typeof url === "string" ? url : url.toString();
  // Hash- and query-only updates keep the current (already based) path.
  if (raw === "" || raw.startsWith("#") || raw.startsWith("?")) return url;
  let parsed: URL;
  try {
    parsed = new URL(raw, window.location.href);
  } catch {
    return url;
  }
  if (parsed.origin !== window.location.origin) return url;
  if (isUnderBase(parsed.pathname)) return url;
  parsed.pathname = withBasePath(parsed.pathname);
  return parsed.toString();
}

function installHistoryBasePath(): void {
  if (BASE_PATH === "" || typeof history === "undefined") return;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);
  history.pushState = (data, unused, url) =>
    push(data, unused, rebaseHistoryUrl(url));
  history.replaceState = (data, unused, url) =>
    replace(data, unused, rebaseHistoryUrl(url));
}

installHistoryBasePath();
