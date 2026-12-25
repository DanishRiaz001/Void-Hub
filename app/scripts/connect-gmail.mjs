// Connects a Gmail mailbox and saves its keys in .env.local. It never shows a key.
// First time: node scripts/connect-gmail.mjs you@example.com path/to/client_secret.json
// Again:      node scripts/connect-gmail.mjs you@example.com
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const file = ".env.local";
const scopes = ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"];
const stop = (text) => {
  console.error(text);
  process.exit(1);
};

const [wanted, clientFile] = process.argv.slice(2);
if (!wanted?.includes("@")) stop("Give the Gmail address to connect.");

const read = (name) => new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(file, "utf8"))?.[1].trim() ?? "";
function save(values) {
  let text = readFileSync(file, "utf8");
  for (const [name, value] of Object.entries(values)) {
    if (!/^[\w.\-/~]+$/.test(value)) stop(`${name} has an unexpected shape. Nothing was saved.`);
    const line = new RegExp(`^${name}=.*$`, "m");
    text = line.test(text) ? text.replace(line, () => `${name}=${value}`) : `${text.trimEnd()}\n${name}=${value}\n`;
  }
  writeFileSync(file, text, { mode: 0o600 });
  chmodSync(file, 0o600);
}

if (clientFile) {
  const client = JSON.parse(readFileSync(clientFile, "utf8")).installed;
  if (!client?.client_id || !client.client_secret) stop("This is not the key file of a Desktop app client.");
  save({ GOOGLE_CLIENT_ID: client.client_id, GOOGLE_CLIENT_SECRET: client.client_secret });
  console.log("Saved GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.");
}
const clientId = read("GOOGLE_CLIENT_ID");
const clientSecret = read("GOOGLE_CLIENT_SECRET");
if (!clientId || !clientSecret) stop("The client is not saved yet. Give the path of its key file.");

const state = randomBytes(32).toString("base64url");
const verifier = randomBytes(48).toString("base64url");
let redirect = "";

async function finish(code) {
  const answer = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirect,
      grant_type: "authorization_code", code_verifier: verifier,
    }),
  });
  const token = await answer.json();
  if (!answer.ok) throw new Error(`Google refused the connection (${token.error}).`);
  const granted = (token.scope ?? "").split(" ");
  if (scopes.some((scope) => !granted.includes(scope))) throw new Error("Both boxes must be ticked. Start again and tick both.");
  if (granted.length !== scopes.length) throw new Error("Google gave more access than this app needs. Nothing was saved.");
  if (!token.refresh_token) throw new Error("Google gave no lasting key. Start again.");
  const profile = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  if (!profile.ok) throw new Error(`Gmail did not answer (${profile.status}).`);
  const { emailAddress } = await profile.json();
  if (emailAddress.toLowerCase() !== wanted.toLowerCase()) throw new Error(`You signed in as ${emailAddress}, not ${wanted}. Nothing was saved.`);
  save({ GOOGLE_REFRESH_TOKEN: token.refresh_token });
  return `Connected ${emailAddress}. GOOGLE_REFRESH_TOKEN is saved.`;
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname !== "/" || url.searchParams.get("state") !== state) return response.writeHead(404).end();
  const code = url.searchParams.get("code");
  let text;
  let failed = false;
  try {
    if (!code) throw new Error("Access was not allowed. Nothing was saved.");
    text = await finish(code);
  } catch (error) {
    failed = true;
    text = error.message;
  }
  console.log(text);
  response.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
  response.end(`${text}\nYou can close this page.`, () => process.exit(failed ? 1 : 0));
});
server.listen(0, "127.0.0.1", () => {
  redirect = `http://127.0.0.1:${server.address().port}`;
  const link = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  link.search = new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: "code", scope: scopes.join(" "), state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    access_type: "offline", prompt: "consent", login_hint: wanted,
  }).toString();
  console.log(`Open this page and allow access:\n${link}`);
});
setTimeout(() => stop("Nobody allowed access within 30 minutes. Start again."), 30 * 60_000);
