import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const skip = /\.(png|jpe?g|gif|webp|ico|woff2?|mp3|mp4|lock|pdf)$/i;
const rules = [
  { id: "aws-access-key", re: /AKIA[0-9A-Z]{16}/ },
  { id: "razorpay-live-key", re: /rzp_live_[A-Za-z0-9]{8,}/ },
  { id: "stripe-live-key", re: /sk_live_[A-Za-z0-9]{8,}/ },
  { id: "github-token", re: /ghp_[A-Za-z0-9]{20,}/ },
  { id: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
];

let failed = false;
for (const file of files) {
  if (skip.test(file) || file === "scripts/secret-scan.mjs") continue;
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const rule of rules) {
    if (rule.re.test(text)) {
      console.error(`${rule.id} ${file}`);
      failed = true;
    }
  }
  const jwt = /eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/g;
  for (const token of text.match(jwt) ?? []) {
    try {
      const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
      if (payload?.role === "service_role") {
        console.error(`supabase-service-role ${file}`);
        failed = true;
        break;
      }
    } catch {
      /* not a decodable token */
    }
  }
}

if (failed) process.exit(1);
console.log("secret scan: no tracked secrets matched");
