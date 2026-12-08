import { getStore } from "@netlify/blobs";
import { ghl, ghlConfigured, findContactByEmail, escHtml } from "./ghl-lib.mjs";

const OWNER_EMAIL = "dax@zeroscapeturf.com";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "cache-control": "no-store" };
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, "content-type": "application/json" } });

const jsq = (x) => JSON.stringify(x).replace(/</g, "\\u003c");

function signedCopyHtml(html, rec) {
  const apply =
    `<script>(function(){var s=${jsq(rec)};function a(){var sa=document.getElementById('cust-sig-area');` +
    `if(sa)sa.innerHTML='<img src="'+s.sig+'" style="max-height:72px;max-width:100%;display:block;margin:8px 0">';` +
    `var dd=document.getElementById('cust-sig-date-display');if(dd)dd.textContent='Date: '+s.date;` +
    `document.querySelectorAll('.cust-initials').forEach(function(el){el.textContent=s.initials||'\\u2713';el.style.color='#15803d';el.style.fontWeight='800';el.onclick=null;});` +
    `document.querySelectorAll('[onclick*="openProposalSigning"]').forEach(function(x){x.onclick=null;x.style.pointerEvents='none';});}` +
    `if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',a);else a();})();<\/script>`;
  const i = html.lastIndexOf("</body>");
  return i < 0 ? html + apply : html.slice(0, i) + apply + html.slice(i);
}

async function uploadToGhl(name, htmlText) {
  const fd = new FormData();
  fd.append("file", new Blob([htmlText], { type: "text/html" }), name);
  fd.append("name", name);
  fd.append("hosted", "false");
  const res = await fetch("https://services.leadconnectorhq.com/medias/upload-file", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.GHL_TOKEN}`, Version: "2021-07-28", Accept: "application/json" },
    body: fd,
  });
  const t = await res.text();
  let d = null; try { d = JSON.parse(t); } catch {}
  if (!res.ok) throw new Error((d && (d.message || d.error)) || `HTTP ${res.status}`);
  return (d && (d.url || (d.data && d.data.url))) || null;
}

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
  // Tell GoHighLevel (best effort): note on the customer + email the owner the signed proposal
  try {
    const raw = await store.get(`ghl/${id}`, { type: "text" });
    if (raw && ghlConfigured()) {
      const g = JSON.parse(raw);
      const link = `${new URL(req.url).origin}/p/${id}`;
      let name = g.email || "Customer";
      try {
        const c = await ghl(`/contacts/${g.contactId}`);
        const ct = (c && c.contact) || c || {};
        name = [ct.firstName, ct.lastName].filter(Boolean).join(" ") || ct.contactName || name;
      } catch {}
      let fileLine = "";
      try {
        const html = await store.get(`html/${id}`, { type: "text" });
        const safe = String(name).replace(/[^A-Za-z0-9 ._-]/g, "").trim() || "Customer";
        const fname = `Signed Proposal - ${safe} - ${rec.signedAt.slice(0, 10)}.html`;
        const url = await uploadToGhl(fname, signedCopyHtml(html || "", rec));
        fileLine = url ? `\nSigned proposal file (saved in GHL Media): ${url}` : "";
      } catch (e) {
        fileLine = `\n(Could not save the signed file to GHL Media: ${String(e.message || e).slice(0, 120)})`;
      }
      try {
        await ghl(`/contacts/${g.contactId}/notes`, {
          method: "POST",
          body: { body: `PROPOSAL SIGNED ${rec.date} (initials ${rec.initials || "n/a"})\nSigned copy: ${link}${fileLine}` },
        });
      } catch {}
      try {
        let owner = await findContactByEmail(OWNER_EMAIL);
        if (!owner) {
          const created = await ghl("/contacts/", {
            method: "POST",
            body: { locationId: process.env.GHL_LOCATION_ID, firstName: "Dax", lastName: "Raymond (ZeroScape owner alerts)", email: OWNER_EMAIL },
          });
          owner = created.contact || created;
        }
        const html =
          `<p>Good news, Dax.</p><p><b>${escHtml(name)}</b> just signed their ZeroScape Turf proposal.</p>` +
          `<p>Signed on: ${escHtml(rec.date)}<br>Initials: ${escHtml(rec.initials || "n/a")}<br>Customer email: ${escHtml(g.email || "")}</p>` +
          `<p><a href="${escHtml(link)}" style="background:#16a34a;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Open the signed proposal</a></p>` +
          `<p>Link: ${escHtml(link)}</p><p>Next: confirm the job with the customer, then create the QuickBooks customer and invoice.</p>`;
        await ghl("/conversations/messages", {
          method: "POST",
          body: { type: "Email", contactId: owner.id, subject: `SIGNED: ${name} accepted their proposal`, html, message: `${name} signed their proposal. Signed copy: ${link}` },
        });
      } catch {}
    }
  } catch {}
  return json({ ok: true });
};
