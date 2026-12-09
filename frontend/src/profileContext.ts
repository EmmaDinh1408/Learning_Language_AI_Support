const context = new AbortController();
let scope = new URLSearchParams(window.location.search).get("profile");

export function bindProfile(id: string | undefined) {
  if (!scope && id) scope = id;
}

export function profileRequest(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers);
  if (scope) headers.set("X-Eve-Profile", scope);
  const signal = init?.signal && typeof AbortSignal.any === "function"
    ? AbortSignal.any([context.signal, init.signal]) : init?.signal ?? context.signal;
  return { ...init, headers, signal: init?.keepalive ? init.signal : signal };
}

export function switchProfile(id?: string) {
  context.abort();
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("profile", id);
  else url.searchParams.delete("profile");
  window.location.replace(url);
}

export function hasProfileScope() { return Boolean(scope); }

export function profileLanguageKey() {
  return scope && scope !== "00000000-0000-0000-0000-000000000000"
    ? "eve-device-language:" + scope : "eve-device-language";
}
