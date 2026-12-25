export type Session = { email: string; owner: string; access: string };
export type SecurityNotice = { address: string; message: string };
let session: Session | null = null;
const channel = new BroadcastChannel("daymark");
export let changed: (
  s: Session | null,
  notice?: SecurityNotice,
) => void = () => {};
export function subscribe(fn: typeof changed) {
  changed = fn;
}
function update(s: Session | null, notice?: SecurityNotice) {
  session = s;
  changed(s, notice);
}
channel.onmessage = (e) => {
  if (e.data?.owner === session?.owner || !e.data) update(e.data);
  else update(null);
};
export async function request(path: string, data?: unknown, access?: string) {
  const res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
    headers: {
      "Content-Type": "application/json",
      ...(access ? { Authorization: "Bearer " + access } : {}),
    },
  });
  if (res.status === 204) return;
  const json = await res.json().catch(() => ({ error: "Request failed." }));
  if (!res.ok) throw Object.assign(Error(json.error), { status: res.status });
  return json;
}
export function publish(s: Session | null, notice?: SecurityNotice) {
  update(s, notice);
  channel.postMessage(s);
}
export function authenticate(input?: unknown, previous?: Session) {
  return navigator.locks.request("daymark-session", async () => {
    if (previous && session !== previous) return;
    try {
      const next = await request(
        input ? "auth/login" : "auth/refresh",
        input || {},
      );
      publish(next);
    } catch (e) {
      if (!input && e instanceof Error && "status" in e && e.status === 401)
        publish(null);
      throw e;
    }
  });
}
export async function api(path: string, data?: unknown) {
  const initial = session;
  if (!initial) throw Error("Sign in again.");
  try {
    return await request(path, data, initial.access);
  } catch (e: any) {
    if (e.status !== 401) throw e;
    await authenticate(undefined, initial);
    if (session?.owner !== initial.owner) throw Error("Account changed.");
    return request(path, data, session.access);
  }
}
export async function logout(all: boolean) {
  await api("auth/logout", { all });
  publish(null);
}
