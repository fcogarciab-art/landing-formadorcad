const REPO = "fcogarciab-art/landing-formadorcad";
const BRANCH = "main";
const FILE_PATH = "ftools/catalogo.js";
const GITHUB_API = "https://api.github.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://landing-formadorcad.pages.dev",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-FormadorCAD-Admin-Key",
  "Access-Control-Max-Age": "86400"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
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
 if(!Array.isArray(catalog)||catalog.length>100)return "Catálogo no válido.";
 const ids=new Set();for(const r of catalog){if(!r||typeof r.id!=="string"||! /^[a-z0-9-]{1,100}$/.test(r.id)||ids.has(r.id)||typeof r.titulo!=="string"||!r.titulo.trim()||r.titulo.length>150||typeof r.descripcion!=="string"||!r.descripcion.trim()||r.descripcion.length>2000||typeof r.activo!=="boolean"||typeof r.mostrarPrecio!=="boolean"||!Number.isFinite(r.precio)||r.precio<0||r.precio>100000||!["compatibilidad","version","estado"].every(k=>typeof r[k]==="string"&&r[k].length<=150)||!r.estado.trim()||!["imagen","video"].every(k=>typeof r[k]==="string"&&r[k].length<=2000&&isHttpsUrl(r[k],true))||!Array.isArray(r.detalles)||r.detalles.length>20||r.detalles.some(d=>typeof d!=="string"||d.length>300))return "Producto no válido o duplicado.";ids.add(r.id);}return null;
}
function buildCatalogFile(catalog){return "window.FORMADORCAD_FTOOLS = "+JSON.stringify(catalog,null,2)+";\n";}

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
  if(new URL(request.url).origin !== "https://landing-formadorcad.pages.dev")return json({ok:false,error:"Publicación disponible únicamente en producción."},403);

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
  const encodedKey = request.headers.get("X-FormadorCAD-Admin-Key");
  let suppliedKey = "";
  try {
    suppliedKey = encodedKey !== null ? decodeURIComponent(encodedKey) : (/^Bearer /i.test(auth) ? auth.slice(7) : "");
  } catch {
    return json({ok:false,error:"Formato de credencial no válido."},401);
  }

  if (!suppliedKey || suppliedKey !== env.RECURSOS_ADMIN_KEY) {
    return json({ ok: false, error: "Clave de publicación incorrecta." }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Solicitud JSON no válida." }, 400);
  }

  if(request.headers.get("Origin") && request.headers.get("Origin") !== "https://landing-formadorcad.pages.dev")return json({ok:false,error:"Origen no permitido."},403);
  const check = body?.accion === "comprobar";
  const catalog = body?.catalog;
  if(!check){const validationError=validateCatalog(catalog);if(validationError)return json({ok:false,error:validationError},400);}

  const encodedPath = FILE_PATH.split("/").map(encodeURIComponent).join("/");
  const getPath = `/repos/${REPO}/contents/${encodedPath}?ref=${encodeURIComponent(BRANCH)}`;

  const currentResponse = await githubRequest(getPath, env.GITHUB_TOKEN);
  if (!currentResponse.ok) {
    const status = currentResponse.status;
    const hint = status === 401 ? "Token no válido o caducado." : status === 403 ? "Acceso denegado o límite de API." : status === 404 ? "Repositorio o catálogo no accesible con este token." : "Fallo de la API de GitHub.";
    return json({ok:false,error:"GitHub respondió HTTP "+status+". "+hint},502);
  }

  const current = await currentResponse.json();
  if(check)return json({ok:true,message:"Autenticación y lectura de GitHub correctas. Sin escritura.",sha:current.sha});
  let existing;try{const bytes=Uint8Array.from(atob(current.content.replace(/\s/g,'')),c=>c.charCodeAt(0));const raw=new TextDecoder().decode(bytes);existing=JSON.parse(raw.replace(/^window\.FORMADORCAD_FTOOLS\s*=\s*/, '').replace(/;\s*$/, ''));}catch{return json({ok:false,error:"No se pudo verificar el catálogo actual."},409);}
  if(JSON.stringify(existing)!==JSON.stringify(body.base))return json({ok:false,error:"El catálogo cambió. Recarga el gestor antes de publicar."},409);
  const content = buildCatalogFile(catalog);

  const updateResponse = await githubRequest(
    `/repos/${REPO}/contents/${encodedPath}`,
    env.GITHUB_TOKEN,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Actualizar catálogo de FTools desde el gestor",
        content: utf8ToBase64(content),
        sha: current.sha,
        branch: BRANCH
      })
    }
  );

  if (!updateResponse.ok) {
    const status = updateResponse.status;
    return json({
      ok: false,
      error: "GitHub rechazó la actualización (HTTP "+status+"). Verifica los permisos de escritura del token."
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
