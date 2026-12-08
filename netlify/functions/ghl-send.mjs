import { getStore } from "@netlify/blobs";
import { ghl, ghlConfigured, findContactByEmail, customFieldIds, escHtml } from "./ghl-lib.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  if (!ghlConfigured()) return json({ ok: false, error: "GoHighLevel key is not set in Netlify (GHL_TOKEN, GHL_LOCATION_ID)." }, 500);
  if (!process.env.GP_SEND_PIN) return json({ ok: false, error: "Set GP_SEND_PIN in Netlify before sending." }, 500);

  let b;
  try { b = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
  if (b.pin !== process.env.GP_SEND_PIN) return json({ ok: false, error: "wrong PIN", badPin: true }, 403);

  const t = b.takeoff || {};
  const email = String(t.email || "").trim();
  const link = String(t.proposalUrl || "");
  const m = link.match(/\/p\/([0-9a-f-]{36})$/i);
  if (!EMAIL.test(email)) return json({ ok: false, error: "The proposal needs a valid customer email." }, 400);
  if (!m || !UUID.test(m[1].toLowerCase())) return json({ ok: false, error: "Create the customer link first." }, 400);
  const proposalId = m[1].toLowerCase();
  const store = getStore({ name: "proposals", consistency: "strong" });
  if (!(await store.getMetadata(`html/${proposalId}`))) return json({ ok: false, error: "That proposal link is not saved." }, 400);
  const origin = new URL(req.url).origin;
  if (link !== `${origin}/p/${proposalId}`) return json({ ok: false, error: "Link does not match this site." }, 400);

  try {
    let contact = await findContactByEmail(email);

    if (b.step === "preview") {
      return json({
        ok: true,
        found: !!contact,
        name: contact ? [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.contactName || email : t.customer || email,
        email,
      });
    }
    if (b.step !== "send") return json({ ok: false, error: "bad step" }, 400);

    if (!contact) {
      if (!b.createIfMissing) return json({ ok: false, error: "No contact with that email.", notFound: true }, 404);
      const parts = String(t.customer || "").trim().split(/\s+/);
      const created = await ghl("/contacts/", {
        method: "POST",
        body: { locationId: process.env.GHL_LOCATION_ID, firstName: parts[0] || "", lastName: parts.slice(1).join(" "), email, address1: t.address || undefined },
      });
      contact = created.contact || created;
    }
    const cid = contact.id;
    const first = (contact.firstName || String(t.customer || "").split(/\s+/)[0] || "there").trim();

    // 1. Update measurement fields (Square Ft, Linear Ft.)
    const ids = await customFieldIds();
    const customFields = [];
    if (ids["contact.square_ft"]) customFields.push({ id: ids["contact.square_ft"], field_value: String(t.squareFt ?? "") });
    if (ids["contact.linear_ft"]) customFields.push({ id: ids["contact.linear_ft"], field_value: String(t.linearFt ?? "") });
    if (customFields.length) await ghl(`/contacts/${cid}`, { method: "PUT", body: { customFields } });

    // 2. Note with the takeoff and link
    const lines = [
      `GroundPlan proposal sent ${new Date().toISOString().slice(0, 10)}`,
      `Link: ${link}`,
      `Square Ft: ${t.squareFt}   Linear Ft.: ${t.linearFt}${t.edging ? " (" + t.edging + ")" : ""}`,
      ...(t.areas || []).map((a) => `- ${a.item} | ${a.label} | ${a.sqFt} sq ft${a.ratePerSqFt ? " @ $" + a.ratePerSqFt : ""}${a.newQuickBooksItem ? " | NEW ITEM" : ""}`),
      ...((t.extras || []).length ? [`Extras: ${t.extras.map((e) => e.item + " x" + e.qty).join(", ")}`] : []),
    ];
    await ghl(`/contacts/${cid}/notes`, { method: "POST", body: { body: lines.join("\n") } });

    // 3. Email the customer through GoHighLevel (shows in the conversation record)
    const html =
      `<p>Hi ${escHtml(first)},</p><p>Your ZeroScape Turf proposal is ready. Tap the button below to review it and sign.</p>` +
      `<p><a href="${escHtml(link)}" style="background:#16a34a;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">View and sign your proposal</a></p>` +
      `<p>If the button does not work, copy this link into your browser:<br>${escHtml(link)}</p><p>Thank you,<br>Dax Raymond<br>ZeroScape Turf</p>`;
    await ghl("/conversations/messages", {
      method: "POST",
      body: { type: "Email", contactId: cid, subject: "Your ZeroScape Turf proposal", html, message: `Your ZeroScape Turf proposal: ${link}` },
    });

    // 4. Remember which contact this proposal belongs to (for the signed notice)
    await store.set(`ghl/${proposalId}`, JSON.stringify({ contactId: cid, email, name: t.customer || "" }));

    return json({ ok: true, sent: true, contactId: cid });
  } catch (e) {
    return json({ ok: false, error: String(e.message || e).slice(0, 300) }, 502);
  }
};
