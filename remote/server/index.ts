import { capsule, endpoint, json, redirect, string, table } from "@spacefast/zero/server";

// The phone remote's relay. A phone posts a tap under the pairing code shown on the laptop;
// the laptop asks for taps newer than the last one it saw. Taps are deleted once they are a minute old.
// It also carries what the ride is doing back to the phone, and, when asked, the ride file.
const CODE = /^[a-z0-9]{6,12}$/, ACTION = /^(gear[+-]|weather(:[a-z]{3,12})?|pacer([+-]|:(on|off|wait|strict))?|sound:(world|music):(on|off)|vol:(world|music)[+-]|glance:(left|right)|look:(off|-?[0-9]{1,3}:-?[0-9]{1,2})|stop|resume|newride|restart|file|hello)$/;

// where Strava sends the rider back to: the sign-in page at the address the ride was opened at, which the ride tells us.
// (Strava itself only ever sends people to the one domain the app is registered with, so a made-up address gets nowhere.)
const stravaBack = (ctx: any, host: string) =>
  "https://" + (/^[a-z0-9.-]{4,100}$/.test(host) ? host : (ctx.env.SPACEFAST_SPACE_SLUG || "golden-hour-ride") + ".space.fast") + "/strava.html";

// Riding together. Each rider posts where they are about once a second under the code in their invite link, and gets back where
// everyone else is. Only a name, a place on the road and what the pedals are doing are kept, and only while the ride goes on:
// leaving deletes it, and anything left behind (a closed laptop) goes soon after. `who` is the rider's own secret and is never sent
// to anyone else; the others know them by their place in the group (0 to 7), which is also their jersey colour.
const ROOM = /^[a-z0-9]{8}$/, WHO = /^[a-z0-9]{16}$/, ROOM_MAX = 8, GONE_MS = 25000, FORGET_MS = 120000;
const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 100) / 100)) : 0; };
const tidyName = (v: unknown) => String(v ?? "").replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16) || "Rider";
const seenBy = (rows: any[], now: number, who = "") =>
  rows.filter((r) => r.who !== "*" && r.who !== who && now - Number(r.at) < GONE_MS).map((r) => ({ ...JSON.parse(r.data), slot: Number(r.slot), age: now - Number(r.at) }));

export default capsule({
  name: "golden-hour-ride",
  schema: {
    taps: table({ code: string(), action: string(), at: string() }).index("by_code", ["code"]),
    files: table({ code: string(), part: string(), name: string(), data: string(), at: string() }).index("by_code", ["code"]),
    riders: table({ room: string(), who: string(), slot: string(), data: string(), at: string() }).index("by_room", ["room"]).index("by_at", ["at"]),
    states: table({ code: string(), data: string(), at: string() }).index("by_code", ["code"]),
  },
  endpoints: {
    tap: endpoint({ mode: "write", method: "POST", path: "/api/remote/tap" }, async (ctx, req) => {
      const body = (await req.json()) as { code?: string; action?: string };
      if (!body || !CODE.test(body.code ?? "") || !ACTION.test(body.action ?? "")) return json({ ok: false });
      const now = Date.now();
      if (Math.random() < 0.1) {                          // tidy taps over a minute old about one tap in ten, to keep each tap quick
        const old = await ctx.db.taps.withIndex("by_code", (r) => r.eq("code", body.code!)).collect();
        for (const row of old) if (now - Number(row.at) > 60000) await ctx.db.taps.delete(row.id);
      }
      await ctx.db.taps.insert({ code: body.code!, action: body.action!, at: String(now) });
      return json({ ok: true, at: now });
    }),
    // the laptop posts what the ride is doing (gear, weather, pacer), so the phone can show it
    setState: endpoint({ mode: "write", method: "POST", path: "/api/remote/state" }, async (ctx, req) => {
      const body = (await req.json()) as { code?: string; state?: unknown };
      const data = JSON.stringify(body?.state ?? {});
      if (!body || !CODE.test(body.code ?? "") || data.length > 1600) return json({ ok: false });
      const old = await ctx.db.states.withIndex("by_code", (r) => r.eq("code", body.code!)).collect();
      for (const row of old) await ctx.db.states.delete(row.id);
      await ctx.db.states.insert({ code: body.code!, data, at: String(Date.now()) });
      return json({ ok: true });
    }),
    getState: endpoint({ mode: "read", method: "GET", path: "/api/remote/state" }, async (ctx, req) => {
      const q = req.query as any, code = String((q && typeof q.get === "function" ? q.get("code") : q?.code) ?? "");
      if (!CODE.test(code)) return json({ state: null });
      const row = await ctx.db.states.withIndex("by_code", (r) => r.eq("code", code)).first();
      return json({ state: row ? JSON.parse(row.data) : null, at: row ? Number(row.at) : 0 });
    }),
    // The ride file, on its way from the laptop to the phone: gzipped, base64, in parts of up to 60,000 characters (the runtime refuses a bigger row).
    // Part 0 clears whatever was there before. The phone clears it again once it has the file.
    putFile: endpoint({ mode: "write", method: "POST", path: "/api/remote/file" }, async (ctx, req) => {
      const body = (await req.json()) as { code?: string; part?: number; of?: number; name?: string; data?: string; clear?: boolean };
      if (!body || !CODE.test(body.code ?? "")) return json({ ok: false });
      const old = await ctx.db.files.withIndex("by_code", (r) => r.eq("code", body.code!)).collect();
      if (body.clear || body.part === 0) for (const row of old) await ctx.db.files.delete(row.id);
      if (body.clear) return json({ ok: true });
      const part = Number(body.part), of = Number(body.of), data = String(body.data ?? ""), name = String(body.name ?? "");
      if (!(part >= 0 && part < of && of <= 40) || data.length > 60000 || !/^[A-Za-z0-9+/=]+$/.test(data) || !/^[a-z0-9-]{1,60}\.fit$/.test(name)) return json({ ok: false });
      await ctx.db.files.insert({ code: body.code!, part: part + "/" + of, name, data, at: String(Date.now()) });
      return json({ ok: true });
    }),
    getFile: endpoint({ mode: "read", method: "GET", path: "/api/remote/file" }, async (ctx, req) => {
      const q = req.query as any, code = String((q && typeof q.get === "function" ? q.get("code") : q?.code) ?? "");
      if (!CODE.test(code)) return json({ file: null });
      const rows = await ctx.db.files.withIndex("by_code", (r) => r.eq("code", code)).collect();
      if (!rows.length) return json({ file: null });
      const of = Number(rows[0].part.split("/")[1]);
      if (rows.length < of) return json({ file: null });           // still arriving
      rows.sort((a, b) => parseInt(a.part) - parseInt(b.part));
      return json({ file: { name: rows[0].name, data: rows.map((r) => r.data).join(""), at: Number(rows[rows.length - 1].at) } });
    }),
    // who is in a group ride, for the invitation to show before you join
    groupLook: endpoint({ mode: "read", method: "GET", path: "/api/group/look" }, async (ctx, req) => {
      const q = req.query as any, room = String((q && typeof q.get === "function" ? q.get("room") : q?.room) ?? "");
      if (!ROOM.test(room)) return json({ ok: false, error: "bad_request" });
      const now = Date.now(), rows = await ctx.db.riders.withIndex("by_room", (r) => r.eq("room", room)).collect(), set = rows.find((r) => r.who === "*");
      return json({ ok: true, max: ROOM_MAX, course: set ? JSON.parse(set.data).course : "", together: set ? JSON.parse(set.data).together : true, riders: seenBy(rows, now) });
    }),
    groupRide: endpoint({ mode: "write", method: "POST", path: "/api/group/ride" }, async (ctx, req) => {
      const b = (await req.json()) as any, room = String(b?.room ?? ""), who = String(b?.who ?? "");
      if (!ROOM.test(room) || !WHO.test(who)) return json({ ok: false, error: "bad_request" });
      const now = Date.now();
      let rows = await ctx.db.riders.withIndex("by_room", (r) => r.eq("room", room)).collect();
      for (const r of rows) if (r.who !== "*" && r.who !== who && now - Number(r.at) > FORGET_MS) await ctx.db.riders.delete(r.id);
      rows = rows.filter((r) => r.who === "*" || r.who === who || now - Number(r.at) <= FORGET_MS);
      const mine = rows.find((r) => r.who === who), others = rows.filter((r) => r.who !== "*" && r.who !== who), here = seenBy(rows, now, who);
      if (b.leave) {
        if (mine) await ctx.db.riders.delete(mine.id);
        if (!others.length) for (const r of rows) if (r !== mine) await ctx.db.riders.delete(r.id);       // the last one out
        return json({ ok: true });
      }
      const course = String(b.course ?? "").slice(0, 60), set = rows.find((r) => r.who === "*");
      let shared = set ? (JSON.parse(set.data) as { course: string; together: boolean }) : { course, together: true };
      if (shared.course !== course) { if (here.length) return json({ ok: false, error: "course", course: shared.course }); shared = { ...shared, course }; }
      if (!mine && here.length >= ROOM_MAX) return json({ ok: false, error: "full" });
      if (typeof b.together === "boolean") shared.together = b.together;
      if (!set) await ctx.db.riders.insert({ room, who: "*", slot: "", data: JSON.stringify(shared), at: String(now) });
      else if (set.data !== JSON.stringify(shared) || now - Number(set.at) > 600000) await ctx.db.riders.update(set.id, { data: JSON.stringify(shared), at: String(now) });
      // a free place in the group. Two who join at the same instant can be given the same one: the later of them moves.
      const taken = others.map((r) => r.slot), free = () => { for (let i = 0; i < ROOM_MAX; i++) if (!taken.includes(String(i))) return String(i); return String(ROOM_MAX - 1); };
      const slot = !mine || others.some((r) => r.slot === mine.slot && r.who < who) ? free() : mine.slot;
      const data = JSON.stringify({ name: tidyName(b.name), pos: num(b.pos, -1e7, 1e7), v: num(b.v, 0, 40), free: num(b.free, 0, 40), w: num(b.w, 0, 2500), c: num(b.c, 0, 250), on: Boolean(b.on), stop: Boolean(b.stop) });
      if (mine) await ctx.db.riders.update(mine.id, { slot, data, at: String(now) });
      else await ctx.db.riders.insert({ room, who, slot, data, at: String(now) });
      if (Math.random() < 0.005) for (const r of await ctx.db.riders.withIndex("by_at", (i) => i.lt("at", String(now - 3600000))).take(50)) await ctx.db.riders.delete(r.id);      // what forgotten rides left behind
      return json({ ok: true, slot: Number(slot), together: shared.together, riders: here });
    }),
    // Strava. The rider's browser sends the ride to Strava itself; these three only do what needs the app's secret key:
    // say whether Strava is set up, send the rider to Strava's sign-in, and swap the sign-in code (or an old key) for a fresh key.
    // Nothing about the rider is kept here: the keys go back to their browser and stay there.
    stravaConfig: endpoint({ mode: "read", method: "GET", path: "/api/strava/config" }, (ctx) =>
      json({ ready: Boolean(ctx.env.STRAVA_CLIENT_ID && ctx.env.STRAVA_CLIENT_SECRET) }),
    ),
    stravaStart: endpoint({ mode: "read", method: "GET", path: "/api/strava/start" }, (ctx, req) => {
      const q = req.query as any, get = (k: string) => String((q && typeof q.get === "function" ? q.get(k) : q?.[k]) ?? ""), state = get("state");
      if (!ctx.env.STRAVA_CLIENT_ID || !/^[a-z0-9]{8,40}$/.test(state)) return redirect("/strava.html?error=not_set_up");
      return redirect("https://www.strava.com/oauth/authorize?client_id=" + encodeURIComponent(ctx.env.STRAVA_CLIENT_ID) + "&response_type=code&approval_prompt=auto&scope=activity%3Awrite"
        + "&redirect_uri=" + encodeURIComponent(stravaBack(ctx, get("host"))) + "&state=" + state);
    }),
    stravaToken: endpoint({ mode: "read", method: "POST", path: "/api/strava/token" }, async (ctx, req) => {
      const body = (await req.json()) as { code?: string; refresh?: string };
      const id = ctx.env.STRAVA_CLIENT_ID, secret = ctx.env.STRAVA_CLIENT_SECRET;
      if (!id || !secret) return json({ ok: false, error: "not_set_up" });
      const code = String(body?.code ?? ""), refresh = String(body?.refresh ?? "");
      if (!/^[A-Za-z0-9_-]{10,200}$/.test(code || refresh)) return json({ ok: false, error: "bad_request" });
      const form = "client_id=" + encodeURIComponent(id) + "&client_secret=" + encodeURIComponent(secret)
        + (code ? "&grant_type=authorization_code&code=" + code : "&grant_type=refresh_token&refresh_token=" + refresh);
      try {
        const r = await fetch("https://www.strava.com/api/v3/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form });
        const j = (await r.json()) as any;
        if (!r.ok || !j?.access_token) { ctx.log.warn("strava token refused", { status: r.status }); return json({ ok: false, error: "refused" }); }
        return json({ ok: true, access: j.access_token, refresh: j.refresh_token, until: j.expires_at, name: j.athlete?.firstname ?? "" });
      } catch (e) {
        ctx.log.error("strava token failed", { message: String((e as Error)?.message ?? e) });
        return json({ ok: false, error: "unreachable" });
      }
    }),
    poll: endpoint({ mode: "read", method: "GET", path: "/api/remote/poll" }, async (ctx, req) => {
      // the query arrives as a plain object or as URLSearchParams, depending on the runtime version
      const q = req.query as any, get = (k: string) => (q && typeof q.get === "function" ? q.get(k) : q?.[k]);
      const code = String(get("code") ?? ""), after = Number(get("after") ?? 0);
      if (get("debug")) return json({ query: typeof q, keys: q ? Object.keys(q) : [], url: req.url, code, after });
      if (!CODE.test(code)) return json({ taps: [], now: Date.now() });
      const rows = await ctx.db.taps.withIndex("by_code", (r) => r.eq("code", code)).collect();
      const taps = rows.map((r) => ({ action: r.action, at: Number(r.at) })).filter((t) => t.at > after).sort((a, b) => a.at - b.at);
      return json({ taps, now: Date.now() });
    }),
  },
});
