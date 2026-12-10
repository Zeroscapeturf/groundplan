import { getStore } from "@netlify/blobs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PICK = "(function(){var v=document.getElementById('bgv');if(!v)return;var c=navigator.connection||{};var big=Math.max(screen.width,screen.height)*(window.devicePixelRatio||1)>=2000;var slow=c.saveData||/(^|-)(2g|3g)$/.test(c.effectiveType||'');v.src=(big&&!slow)?'/media/bg-4k.mp4':'/media/bg-1080.mp4';v.muted=true;var p=v.play();if(p&&p.catch)p.catch(function(){});})();";
const esc = (s) => JSON.stringify(s).replace(/</g, "\\u003c").split(String.fromCharCode(0x2028)).join("\\u2028").split(String.fromCharCode(0x2029)).join("\\u2029");


const THANKS = `(function(){
var CSS='#gp-thx{position:fixed;inset:0;z-index:99999;overflow:auto;display:none;font-family:Segoe UI,Arial,sans-serif;color:#fff;background:#14532d center/cover no-repeat}#gp-thx .ov{min-height:100%;display:flex;align-items:center;justify-content:center;padding:24px;background:linear-gradient(180deg,rgba(6,40,20,.78),rgba(6,40,20,.92))}#gp-thx .card{max-width:560px;text-align:center}#gp-thx h1{font-size:34px;margin:14px 0 8px;line-height:1.15}#gp-thx p{font-size:17px;line-height:1.55;margin:10px 0;color:#e7f6ec}#gp-thx .steps{text-align:left;background:rgba(255,255,255,.12);border-radius:14px;padding:14px 20px;margin:18px 0}#gp-thx .steps div{margin:8px 0;font-size:16px}#gp-thx .steps b{color:#86efac}#gp-thx button{background:#16a34a;color:#fff;border:0;border-radius:10px;padding:13px 26px;font-size:16px;font-weight:700;cursor:pointer;margin-top:8px}#gp-thx .ck{width:76px;height:76px;border-radius:50%;background:#16a34a;margin:0 auto;display:flex;align-items:center;justify-content:center;font-size:44px;box-shadow:0 0 0 10px rgba(134,239,172,.25)}';
var HTML='<div class="ov"><div class="card"><div class="ck">&#10003;</div><h1>Congratulations &mdash; your new yard is officially on its way!</h1><p>Your signed proposal has been sent to the ZeroScape Turf team. We will be in touch very soon about your project.</p><div class="steps"><div><b>1.</b> We review your signed proposal and confirm your details.</div><div><b>2.</b> We reach out to lock in your install date.</div><div><b>3.</b> Soon you get a green, low-maintenance yard that looks perfect all year, with no mowing and no watering.</div></div><p>Picture those weekends: more time outside, zero yard work.</p><p><b>Thank you for choosing ZeroScape Turf.</b></p><button onclick="document.getElementById(\\'gp-thx\\').style.display=\\'none\\'">View my signed proposal</button></div></div>';
function show(){
  if(document.getElementById('gp-thx'))return;
  var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  var d=document.createElement('div');d.id='gp-thx';d.innerHTML=HTML;
  var ph=document.querySelector('[style*="data:image/jpeg"]');
  if(ph&&ph.style.backgroundImage)d.style.backgroundImage=ph.style.backgroundImage;
  document.body.appendChild(d);d.style.display='block';window.scrollTo(0,0);
}
var of=window.fetch;
window.fetch=function(u){
  var p=of.apply(this,arguments);
  try{if(String(u)===window.GP_SIGN_URL){p.then(function(r){return r.clone().json();}).then(function(j){if(j&&j.ok)show();}).catch(function(){});}}catch(e){}
  return p;
};
})();`;

export default async (req) => {
  const url = new URL(req.url);
  const cands = [url.pathname.split("/").filter(Boolean).pop() || "", (url.searchParams.get("id") || "").replace(/\/+$/, "")].map((x) => x.toLowerCase());
  const id = cands.find((x) => UUID.test(x)) || "";
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const store = getStore({ name: "proposals", consistency: "strong" });
  let html = await store.get(`html/${id}`, { type: "text" });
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
    `if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();})();</script>` +
    `<script>${THANKS}</script>`;
  const origin = new URL(req.url).origin;
  const bgv = `<style>@media print{.gp-cover-video{display:none}}</style><script>(function(){function go(){var el=document.getElementById('gp-cover-photo')||document.querySelector('[style*="574/838"],[style*="574 / 838"]');if(!el||el.querySelector('video'))return;` +
    `var v=document.createElement('video');v.id='bgv';v.className='gp-cover-video';v.autoplay=true;v.muted=true;v.loop=true;v.playsInline=true;v.setAttribute('playsinline','');v.setAttribute('muted','');v.preload='auto';v.poster='${origin}/media/bg-poster.jpg';` +
    `v.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block';el.insertBefore(v,el.firstChild);` +
    `${PICK.replace(/'\/media\//g, "'" + origin + "/media/")}}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();})();</script>`;
  const bi = html.lastIndexOf("</body>");
  if (bi >= 0) html = html.slice(0, bi) + bgv + html.slice(bi);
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
