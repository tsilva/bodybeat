function publicAssets() {
  const base = globalThis.document?.querySelector?.<HTMLMetaElement>(
    'meta[name="public-assets"]',
  )?.content;
  return base || location.origin + "/";
}

export function poseModelUrl() {
  return new URL("models/movenet/model.json", publicAssets()).href;
}

export function handWorkerUrl() {
  const url = new URL("/workers/hands.js", location.origin);
  const digest = new URL(publicAssets()).pathname.match(
    /^\/site-assets\/bundle\/([a-f0-9]{64})\/$/,
  );
  if (digest) url.searchParams.set("bundle", digest[1]);
  return url;
}
