// Encrypts private/30 (git-ignored) into public/30.
// Run with `npm run lock:30` after editing anything in private/30.
import { readFile, writeFile, readdir, rm } from "node:fs/promises";
import { randomBytes, webcrypto } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "private/30");
const output = path.join(root, "public/30");

// Must match public/30/index.html.
const ITERATIONS = 600_000;
const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

// link.txt holds the secret for the no-password link: /30#<secret>
const linkFile = path.join(source, "link.txt");
async function loadLinkSecret() {
  try {
    return await readFile(linkFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const secret = randomBytes(12).toString("hex");
    await writeFile(linkFile, secret + "\n", { mode: 0o600 });
    return secret;
  }
}

// password.txt lists the accepted passwords, one per line.
const passwords = (await readFile(path.join(source, "password.txt"), "utf8")).split("\n");
const secrets = [...passwords, await loadLinkSecret()].map(normalize).filter(Boolean);

const { subtle } = webcrypto;
const salt = randomBytes(16);
const rawKey = randomBytes(32);
const key = await subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);

async function encrypt(data, withKey = key) {
  const iv = randomBytes(12);
  const sealed = await subtle.encrypt({ name: "AES-GCM", iv }, withKey, data);
  return Buffer.concat([iv, Buffer.from(sealed)]);
}

async function makeSlot(secret) {
  const material = await subtle.importKey(
    "raw", new TextEncoder().encode(secret), "PBKDF2", false, ["deriveKey"]
  );
  const secretKey = await subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt"]
  );
  return (await encrypt(rawKey, secretKey)).toString("base64");
}

let html = await readFile(path.join(source, "content.html"), "utf8");
const names = [...new Set([...html.matchAll(/data-photo="([\w-]+)"/g)].map((m) => m[1]))];
const files = new Map();
for (const name of names) {
  const file = `${randomBytes(6).toString("hex")}.bin`;
  files.set(file, await encrypt(await readFile(path.join(source, "photos", `${name}.jpg`))));
  html = html.replaceAll(`data-photo="${name}"`, `data-photo="${file}"`);
}
files.set("content.json", JSON.stringify({
  salt: salt.toString("base64"),
  slots: await Promise.all(secrets.map(makeSlot)),
  body: (await encrypt(Buffer.from(html))).toString("base64"),
}));

for (const file of await readdir(output)) {
  if (file.endsWith(".bin")) await rm(path.join(output, file));
}
for (const [file, data] of files) await writeFile(path.join(output, file), data);

console.log(`Locked the page and ${names.length} photos into public/30.`);
