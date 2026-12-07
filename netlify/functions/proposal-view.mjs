import { getStore } from "@netlify/blobs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const esc = (s) => JSON.stringify(s).replace(/</g, "\\u003c").split(String.fromCharCode(0x2028)).join("\\u2028").split(String.fromCharCode(0x2029)).join("\\u2029");

export default async (req) => {
  const url = new URL(req.url);
  const cands = [url.pathname.split("/").filter(Boolean).pop() || "", (url.searchParams.get("id") || "").replace(/\/+$/, "")].map((x) => x.toLowerCase());
  const id = cands.find((x) => UUID.test(x)) || "";
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const store = getStore({ name: "proposals", consistency: "strong" });
  const html = await store.get(`html/${id}`, { type: "text" });
  if (html === null) return new Response("Proposal not found", { status: 404 });
  let signed = null;
  const raw = await store.get(`sig/${id}`, { type: "text" });
  if (raw) { try { signed = JSON.parse(raw); } catch {} }

  const inject =
    `<script>window.GP_PROPOSAL_ID=${esc(id)};window.GP_SIGN_URL=${esc(url.origin + "/.netlify/functions/proposal-sign")};window.GP_SIGNED=${esc(signed)};` +
    `(function(){var s=window.GP_SIGNED;if(!s)return;function apply(){var sa=document.getElementById('cust-sig-area');` +
    `if(sa)sa.innerHTML='<img src="'+s.sig+'" style="max-height:72px;max-width:100%;display:block;margin:8px 0">';` +
    `var dd=document.getElementById('cust-sig-date-display');if(dd)dd.textContent='Date: '+s.date;` +
    `document.querySelectorAll('.cust-initials').forEach(function(el){el.textContent=s.initials||'\\u2713';el.style.color='#15803d';el.style.fontWeight='800';el.onclick=null;});` +
    `document.querySelectorAll('[onclick*="openProposalSigning"]').forEach(function(x){x.onclick=null;x.style.pointerEvents='none';});}` +
    `if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();})();</script>`;
  const i = html.lastIndexOf("</body>");
  const full = html.slice(0, i) + inject + html.slice(i);

  const enc = new TextEncoder().encode(full);
  const CH = 512 * 1024;
  let off = 0;
  const stream = new ReadableStream({
    pull(c) {
      if (off >= enc.length) return c.close();
      c.enqueue(enc.slice(off, off + CH));
      off += CH;
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
      "content-security-policy": "sandbox allow-scripts allow-modals allow-downloads",
    },
  });
};
