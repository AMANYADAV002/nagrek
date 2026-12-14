import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !anonKey || !secret) {
  console.error("FAIL  supabase env is missing");
  process.exit(1);
}

const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const tables = ["user_map_settings", "saved_places", "trips", "trip_points"];
let failed = false;

for (const table of tables) {
  const { error } = await admin.from(table).select("*", { head: true, count: "exact" });
  if (error) {
    failed = true;
    console.error(`FAIL  ${table}  ${error.code ?? "error"}`);
  } else {
    console.log(`PASS  ${table}`);
  }
}

const counted = await admin.from("trips").select("*", { head: true, count: "exact" });
const anonRead = await anon.from("trips").select("id").limit(5);
const anonRows = anonRead.data?.length ?? 0;
if (anonRead.error || ((counted.count ?? 0) > 0 && anonRows === 0)) {
  console.log("PASS  anonymous visitors cannot read trips");
} else if ((counted.count ?? 0) === 0 && anonRows === 0) {
  console.log("PASS  anonymous trip read returned no rows (table is empty, so a hidden row was not observed)");
} else {
  failed = true;
  console.error("FAIL  anonymous trip read returned rows");
}

if (failed) process.exit(1);
