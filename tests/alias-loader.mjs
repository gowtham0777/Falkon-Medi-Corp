import path from "node:path";
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

globalThis.__TEST_ENV__ = {
  VITE_SUPABASE_URL: "http://localhost",
  VITE_SUPABASE_ANON_KEY: "test-anon-key",
  VITE_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key"
};

function toCompiledFileUrl(specifier) {
  const relative = specifier.slice(2);
  const basePath = path.resolve(process.cwd(), ".test-build", "src", relative);

  if (path.extname(basePath)) {
    return pathToFileURL(basePath).href;
  }

  const directFile = `${basePath}.js`;
  if (fs.existsSync(directFile)) {
    return pathToFileURL(directFile).href;
  }

  const indexFile = path.join(basePath, "index.js");
  if (fs.existsSync(indexFile)) {
    return pathToFileURL(indexFile).href;
  }

  return pathToFileURL(directFile).href;
}

function resolveExtensionlessRelative(specifier, parentURL) {
  if (!specifier.startsWith(".") && !specifier.startsWith("/")) {
    return null;
  }

  const parentPath = parentURL ? path.dirname(fileURLToPath(parentURL)) : process.cwd();
  const basePath = path.resolve(parentPath, specifier);

  if (path.extname(basePath)) {
    return null;
  }

  const directFile = `${basePath}.js`;
  if (fs.existsSync(directFile)) {
    return pathToFileURL(directFile).href;
  }

  const indexFile = path.join(basePath, "index.js");
  if (fs.existsSync(indexFile)) {
    return pathToFileURL(indexFile).href;
  }

  return null;
}

export async function resolve(specifier, context, defaultResolve) {
  if (specifier.startsWith("@/")) {
    return {
      url: toCompiledFileUrl(specifier),
      shortCircuit: true
    };
  }

  const relativeUrl = resolveExtensionlessRelative(specifier, context.parentURL);
  if (relativeUrl) {
    return {
      url: relativeUrl,
      shortCircuit: true
    };
  }

  return defaultResolve(specifier, context, defaultResolve);
}

export function initializeImportMeta(meta) {
  meta.env ??= globalThis.__TEST_ENV__;
}
