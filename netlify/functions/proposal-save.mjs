import { getStore } from "@netlify/blobs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
  const { id, part, total, data } = b || {};
  if (typeof id !== "string" || !UUID.test(id)) return json({ ok: false, error: "bad id" }, 400);
  if (!Number.isInteger(part) || !Number.isInteger(total) || total < 1 || total > 30 || part < 0 || part >= total)
    return json({ ok: false, error: "bad part" }, 400);
  if (typeof data !== "string" || data.length > 1500000) return json({ ok: false, error: "bad data" }, 400);

  const store = getStore({ name: "proposals", consistency: "strong" });
  if (await store.getMetadata(`html/${id}`)) return json({ ok: false, error: "exists" }, 409);

  await store.set(`tmp/${id}/${part}`, data);
  if (part !== total - 1) return json({ ok: true, done: false });

  const parts = [];
  for (let i = 0; i < total; i++) {
    const p = await store.get(`tmp/${id}/${i}`, { type: "text" });
    if (p === null) return json({ ok: false, error: `missing part ${i}` }, 400);
    parts.push(p);
  }
  const html = parts.join("");
  if (!html.includes("</body>") || !html.includes("proposal-sign-modal")) return json({ ok: false, error: "not a proposal" }, 400);
  await store.set(`html/${id}`, html, { metadata: { createdAt: new Date().toISOString() } });
  for (let i = 0; i < total; i++) await store.delete(`tmp/${id}/${i}`);
  return json({ ok: true, done: true });
};
