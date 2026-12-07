import { getStore } from "@netlify/blobs";
import { ghl, ghlConfigured } from "./ghl-lib.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "cache-control": "no-store" };
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, "content-type": "application/json" } });

export default async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  let b;
  try { b = JSON.parse(await req.text()); } catch { return json({ ok: false, error: "bad json" }, 400); }
  const { id, sig, initials, date } = b || {};
  if (typeof id !== "string" || !UUID.test(id)) return json({ ok: false, error: "bad id" }, 400);
  if (typeof sig !== "string" || !sig.startsWith("data:image/png;base64,") || sig.length > 400000)
    return json({ ok: false, error: "bad signature" }, 400);
  const store = getStore({ name: "proposals", consistency: "strong" });
  if (!(await store.getMetadata(`html/${id}`))) return json({ ok: false, error: "unknown proposal" }, 404);
  if (await store.getMetadata(`sig/${id}`)) return json({ ok: false, error: "already signed" }, 409);
  const rec = {
    sig,
    initials: String(initials || "").slice(0, 6),
    date: String(date || "").slice(0, 40),
    signedAt: new Date().toISOString(),
  };
  await store.set(`sig/${id}`, JSON.stringify(rec), { metadata: { signedAt: rec.signedAt } });
  // Tell GoHighLevel (best effort) so the signed proposal is in the customer's record
  try {
    const raw = await store.get(`ghl/${id}`, { type: "text" });
    if (raw && ghlConfigured()) {
      const g = JSON.parse(raw);
      const link = `${new URL(req.url).origin}/p/${id}`;
      await ghl(`/contacts/${g.contactId}/notes`, {
        method: "POST",
        body: { body: `PROPOSAL SIGNED ${rec.date} (initials ${rec.initials || "n/a"})\nSigned copy: ${link}` },
      });
    }
  } catch {}
  return json({ ok: true });
};
