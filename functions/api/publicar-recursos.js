const REPO = "fcogarciab-art/landing-formadorcad";
const BRANCH = "main";
const FILE_PATH = "recursos/recursos.js";
const GITHUB_API = "https://api.github.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders
    }
  });
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function isHttpsUrl(value, allowEmpty = false) {
  if (allowEmpty && !value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateCatalog(catalog) {
  if (!Array.isArray(catalog)) return "El catálogo debe ser una matriz.";
  if (catalog.length > 500) return "El catálogo supera el límite permitido.";

  const ids = new Set();
  const validTypes = new Set(["ejercicios", "ilogic", "autolisp", "fusion-addins"]);

  for (let i = 0; i < catalog.length; i++) {
    const r = catalog[i];

    if (!r || typeof r !== "object" || Array.isArray(r)) {
      return `Recurso ${i + 1}: formato no válido.`;
    }

    if (typeof r.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.id)) {
      return `Recurso ${i + 1}: identificador no válido.`;
    }
    if (ids.has(r.id)) return `Identificador duplicado: ${r.id}.`;
    ids.add(r.id);

    if (!validTypes.has(r.tipo)) return `Recurso ${r.id}: categoría no válida.`;
    if (typeof r.titulo !== "string" || !r.titulo.trim()) return `Recurso ${r.id}: falta el título.`;
    if (typeof r.descripcion !== "string" || !r.descripcion.trim()) return `Recurso ${r.id}: falta la descripción.`;
    if (typeof r.producto !== "string" || !r.producto.trim()) return `Recurso ${r.id}: falta el software.`;
    if (typeof r.compatibilidad !== "string" || !r.compatibilidad.trim()) return `Recurso ${r.id}: falta la compatibilidad.`;
    if (typeof r.version !== "string" || !r.version.trim()) return `Recurso ${r.id}: falta la versión.`;
    if (!isHttpsUrl(r.imagen)) return `Recurso ${r.id}: la miniatura debe usar HTTPS.`;
    if (!isHttpsUrl(r.archivo)) return `Recurso ${r.id}: la descarga debe usar HTTPS.`;
    if (!isHttpsUrl(r.video, true)) return `Recurso ${r.id}: el vídeo debe usar HTTPS.`;
  }

  return null;
}

function buildCatalogFile(catalog) {
  return "// FORMADORCAD · Catálogo de recursos\n" +
    "// Publicado automáticamente desde gestor-recursos.html\n\n" +
    "window.FORMADORCAD_RECURSOS = " +
    JSON.stringify(catalog, null, 2) +
    ";\n";
}

async function githubRequest(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/vnd.github+json");
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  headers.set("User-Agent", "FormadorCAD-Resources-Publisher");

  return fetch(`${GITHUB_API}${path}`, {
    ...options,
    headers
  });
}

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return json({ ok: false, error: "Método no permitido." }, 405);
  }

  if (!env.GITHUB_TOKEN || !env.RECURSOS_ADMIN_KEY) {
    return json({
      ok: false,
      error: "El publicador todavía no tiene configurados los secretos de Cloudflare."
    }, 503);
  }

  const auth = request.headers.get("Authorization") || "";
  const suppliedKey = auth.startsWith("Bearer ") ? auth.slice(7) : "";

  if (!suppliedKey || suppliedKey !== env.RECURSOS_ADMIN_KEY) {
    return json({ ok: false, error: "Clave de publicación incorrecta." }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Solicitud JSON no válida." }, 400);
  }

  const catalog = body?.catalog;
  const validationError = validateCatalog(catalog);
  if (validationError) {
    return json({ ok: false, error: validationError }, 400);
  }

  const encodedPath = FILE_PATH.split("/").map(encodeURIComponent).join("/");
  const getPath = `/repos/${REPO}/contents/${encodedPath}?ref=${encodeURIComponent(BRANCH)}`;

  const currentResponse = await githubRequest(getPath, env.GITHUB_TOKEN);
  if (!currentResponse.ok) {
    const detail = await currentResponse.text();
    return json({
      ok: false,
      error: "No se pudo leer recursos.js en GitHub.",
      detail: detail.slice(0, 500)
    }, 502);
  }

  const current = await currentResponse.json();
  const content = buildCatalogFile(catalog);

  const updateResponse = await githubRequest(
    `/repos/${REPO}/contents/${encodedPath}`,
    env.GITHUB_TOKEN,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Actualizar catálogo de recursos desde el gestor",
        content: utf8ToBase64(content),
        sha: current.sha,
        branch: BRANCH
      })
    }
  );

  if (!updateResponse.ok) {
    const detail = await updateResponse.text();
    return json({
      ok: false,
      error: "GitHub rechazó la actualización.",
      detail: detail.slice(0, 500)
    }, 502);
  }

  const updated = await updateResponse.json();

  return json({
    ok: true,
    message: "Catálogo publicado correctamente.",
    commit: updated?.commit?.sha || null,
    commitUrl: updated?.commit?.html_url || null
  });
}
