import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const apiBaseUrl = (process.env.VITE_API_URL || process.env.API_URL || "http://localhost:3010").replace(/\/+$/, "");
const email = process.env.KASO_EMAIL || "admin@kaso.com";
const password = process.env.KASO_PASSWORD || "kaso123";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function jsonOrText(res) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) return res.json();
  return res.text();
}

async function login() {
  const res = await fetch(`${apiBaseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const body = await jsonOrText(res);
    throw new Error(`Login failed (${res.status}): ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
  const data = await res.json();
  if (!data?.access_token) throw new Error("Login response missing access_token");
  return data.access_token;
}

async function getMe(token) {
  const res = await fetch(`${apiBaseUrl}/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`GET /me failed (${res.status})`);
  return res.json();
}

async function listCases(token) {
  const res = await fetch(`${apiBaseUrl}/cases`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`GET /cases failed (${res.status})`);
  return res.json();
}

async function uploadPdf(token, pdfPath) {
  const buffer = fs.readFileSync(pdfPath);
  const file = new File([buffer], path.basename(pdfPath), { type: "application/pdf" });
  const form = new FormData();
  form.set("file", file);

  const res = await fetch(`${apiBaseUrl}/cases/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const body = await jsonOrText(res);
    throw new Error(`POST /cases/upload failed (${res.status}): ${typeof body === "string" ? body : JSON.stringify(body)}`);
  }
  return res.json();
}

async function pollCase(token, caseId, { timeoutMs = 30_000, intervalMs = 1500 } = {}) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const cases = await listCases(token);
    const found = Array.isArray(cases) ? cases.find((c) => c.id === caseId) : null;
    if (found && found.estado && found.updatedAt) return found;
    await sleep(intervalMs);
  }
  throw new Error(`Timeout esperando caso ${caseId} en GET /cases`);
}

async function main() {
  console.log(`[smoke] API: ${apiBaseUrl}`);
  console.log(`[smoke] User: ${email}`);

  const token = await login();
  const me = await getMe(token);
  console.log(`[smoke] Auth OK (role=${me.role}, email=${me.email})`);

  const before = await listCases(token);
  console.log(`[smoke] GET /cases OK (count=${Array.isArray(before) ? before.length : "?"})`);

  const rootPdfPath = path.resolve(process.cwd(), "..", "test-upload.pdf");
  const pdfPath = process.env.KASO_PDF_PATH ? path.resolve(process.env.KASO_PDF_PATH) : rootPdfPath;
  if (!fs.existsSync(pdfPath)) {
    throw new Error(`No se encontró PDF para upload en: ${pdfPath}. Seteá KASO_PDF_PATH a un .pdf válido.`);
  }

  const created = await uploadPdf(token, pdfPath);
  if (!created?.id) throw new Error("Upload response missing id");
  console.log(`[smoke] Upload OK (caseId=${created.id})`);

  const afterCreate = await pollCase(token, created.id, { timeoutMs: 10_000, intervalMs: 1000 });
  console.log(`[smoke] Case visible (estado=${afterCreate.estado})`);

  // El worker puede tardar; solo verificamos que el caso existe y el dashboard lo pueda listar.
  console.log("[smoke] OK");
}

main().catch((err) => {
  console.error(`[smoke] FAILED: ${err?.message || err}`);
  process.exit(1);
});

