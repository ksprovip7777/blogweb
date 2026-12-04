"use strict";

  async function apiPost(payload) {
    const body = {
      ...payload,
      user: user(),
      requestId: payload.requestId || (crypto.randomUUID ? crypto.randomUUID() : "REQ_" + Date.now())
    };
    const timeoutMs = body.action === "uploadEvidence" ? 210000 :
      (body.action === "enqueueImportChunk" ? 120000 : 60000);
    const res = await fetchWithTimeout(gasUrl(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body)
    }, timeoutMs);
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }
