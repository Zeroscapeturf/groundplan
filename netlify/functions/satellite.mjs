// Returns a satellite image of an address (or lat/lng) plus its real-world scale.
// Needs GOOGLE_MAPS_KEY (Maps Static API + Geocoding API enabled) and GP_SEND_PIN in Netlify.
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const key = process.env.GOOGLE_MAPS_KEY || process.env.Google_maps_key || process.env.google_maps_key;
  if (!key) return json({ ok: false, error: "Map key not set yet. Add GOOGLE_MAPS_KEY in Netlify." }, 500);
  if (!process.env.GP_SEND_PIN) return json({ ok: false, error: "Set GP_SEND_PIN in Netlify first." }, 500);
  let b;
  try { b = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
  if (b.pin !== process.env.GP_SEND_PIN) return json({ ok: false, error: "wrong PIN", badPin: true }, 403);

  let lat = Number(b.lat), lng = Number(b.lng), label = "";
  const zoom = Math.max(17, Math.min(21, Math.round(Number(b.zoom) || 20)));
  try {
    if (!(isFinite(lat) && isFinite(lng) && b.lat != null && b.lng != null)) {
      const addr = String(b.address || "").trim().slice(0, 200);
      if (!addr) return json({ ok: false, error: "Enter an address." }, 400);
      const g = await (await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(addr)}&key=${key}`)).json();
      if (!g.results || !g.results.length) return json({ ok: false, error: "Address not found" + (g.error_message ? ": " + g.error_message : "") }, 404);
      lat = g.results[0].geometry.location.lat; lng = g.results[0].geometry.location.lng; label = g.results[0].formatted_address;
    }
    const url = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=640x640&scale=2&maptype=satellite&format=jpg&key=${key}`;
    const r = await fetch(url);
    if (!r.ok || !(r.headers.get("content-type") || "").startsWith("image/")) {
      return json({ ok: false, error: "Map image failed (" + r.status + "). Check that Maps Static API is enabled." }, 502);
    }
    const buf = Buffer.from(await r.arrayBuffer());
    // ground distance per pixel of the 1280px image
    const metersPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom) / 2;
    return json({ ok: true, image: "data:image/jpeg;base64," + buf.toString("base64"), lat, lng, zoom, label, feetPerPx: metersPerPx * 3.28084, px: 1280 });
  } catch (e) {
    return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 502);
  }
};
