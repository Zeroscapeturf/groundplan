// Address predictions as you type. Needs GOOGLE_MAPS_KEY with "Places API" (New) or "Places API" enabled, and GP_SEND_PIN.
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const key = process.env.GOOGLE_MAPS_KEY || process.env.Google_maps_key || process.env.google_maps_key;
  if (!key || !process.env.GP_SEND_PIN) return json({ ok: false, error: "not configured" }, 500);
  let b;
  try { b = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
  if (b.pin !== process.env.GP_SEND_PIN) return json({ ok: false, error: "wrong PIN" }, 403);
  const q = String(b.q || "").trim().slice(0, 120);
  if (q.length < 3) return json({ ok: true, items: [] });
  const bias = { circle: { center: { latitude: 37.1, longitude: -113.58 }, radius: 50000 } }; // St. George area
  try {
    const r = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Goog-Api-Key": key },
      body: JSON.stringify({ input: q, includedRegionCodes: ["us"], locationBias: bias }),
    });
    const j = await r.json();
    if (r.ok) {
      const items = (j.suggestions || []).filter(s => s.placePrediction).slice(0, 5).map(s => s.placePrediction.text.text);
      return json({ ok: true, items });
    }
    // fallback: legacy Places API
    const u = `https://maps.googleapis.com/maps/api/place/autocomplete/json?input=${encodeURIComponent(q)}&types=address&components=country:us&location=37.1,-113.58&radius=50000&key=${key}`;
    const l = await (await fetch(u)).json();
    if (l.status === "OK" || l.status === "ZERO_RESULTS") return json({ ok: true, items: (l.predictions || []).slice(0, 5).map(p => p.description) });
    return json({ ok: false, error: (j.error && j.error.message) || l.error_message || l.status }, 502);
  } catch (e) {
    return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 502);
  }
};
