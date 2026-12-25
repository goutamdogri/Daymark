import type { Mail } from "./security.ts";
export function mailRelay(origin: string, key: string): Mail {
  return async (to, code, purpose, proposedEmail) => {
    const response = await fetch(origin + "/api/mail", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ to, code, purpose, proposedEmail }),
    });
    if (response.status !== 204) throw Error("Email delivery failed");
  };
}
