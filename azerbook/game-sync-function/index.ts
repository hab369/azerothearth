// game-sync: the azerbook PC sync program uploads the addon's saved files here.
// It authenticates with a per-character sync key made on the website (Settings > Game sync).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseSavedVariables, azbBuildImport } from "./azb.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const key = String(body?.key || "");
  // files: saved-file texts, or { char, text } where char is the character a per-character file belongs to
  const files: { char?: string; text: string }[] = (Array.isArray(body?.files) ? body.files : [])
    .map((f: any) => typeof f === "string" ? { text: f } : { char: typeof f?.char === "string" ? f.char : undefined, text: String(f?.text ?? "") })
    .filter((f: any) => f.text);
  if (!/^azb_[0-9a-f]{48}$/.test(key)) return json({ error: "That sync key isn't valid. Make one on the website under Settings > Game sync." }, 401);
  if (!files.length) return json({ error: "No files were sent" }, 400);
  if (files.reduce((n, f) => n + f.text.length, 0) > 8_000_000) return json({ error: "Files too large" }, 413);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: row } = await admin.from("sync_keys").select("id, profile:profiles(id, name, owner)").eq("key_hash", await sha256(key)).maybeSingle();
  const profile: any = row?.profile;
  if (!row || !profile?.owner) return json({ error: "That sync key isn't recognized. It may have been removed on the website." }, 401);

  let result: any;
  try {
    const parsed = [];
    for (const f of files) {
      try { const sv: any = parseSavedVariables(f.text); if (f.char && sv.AzerbookDB) sv.AzerbookDB.me = f.char; parsed.push(sv); }
      catch (_) { /* skip files that aren't azerbook's */ }
    }
    if (!parsed.length) throw new Error("None of those files are azerbook saved files.");
    const built: any = azbBuildImport(parsed, profile.name);
    if (built.choose) throw new Error(`${profile.name} isn't in these saved files. Log in to ${profile.name} in the game once with the addon on.`);
    const { data, error } = await admin.rpc("import_for_user", { uid: profile.owner, payload: built.payload });
    if (error) throw new Error(error.message);
    result = { ok: true, character: profile.name, ...data };
  } catch (e) {
    result = { ok: false, character: profile.name, error: (e as Error).message };
  }
  await admin.from("sync_keys").update({ last_used: new Date().toISOString(), last_result: result }).eq("id", row.id);
  await admin.from("profiles").update({ last_seen: new Date().toISOString() }).eq("id", profile.id);
  return json(result, result.ok ? 200 : 422);
});
