const BASE = "https://services.leadconnectorhq.com";

export function ghlConfigured() {
  return !!(process.env.GHL_TOKEN && process.env.GHL_LOCATION_ID);
}

export async function ghl(path, { method = "GET", body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GHL_TOKEN}`,
      Version: "2021-07-28",
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 300) }; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
    throw new Error(`GHL ${method} ${path.split("?")[0]}: ${Array.isArray(msg) ? msg.join("; ") : msg}`);
  }
  return data;
}

export async function findContactByEmail(email) {
  const loc = process.env.GHL_LOCATION_ID;
  const d = await ghl(`/contacts/?locationId=${encodeURIComponent(loc)}&query=${encodeURIComponent(email)}&limit=10`);
  const list = (d && d.contacts) || [];
  return list.find((c) => (c.email || "").toLowerCase() === email.toLowerCase()) || null;
}

export async function customFieldIds() {
  const loc = process.env.GHL_LOCATION_ID;
  const d = await ghl(`/locations/${encodeURIComponent(loc)}/customFields`);
  const out = {};
  for (const f of (d && d.customFields) || []) if (f.fieldKey) out[f.fieldKey] = f.id;
  return out;
}

export const escHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
