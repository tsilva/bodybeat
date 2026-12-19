function publicAssets() {
  const base = globalThis.document?.querySelector?.<HTMLMetaElement>(
    'meta[name="public-assets"]',
  )?.content;
  return base || location.origin + "/";
}

function bundleDigest(base: string) {
  return new URL(base).pathname.match(
    /^\/site-assets\/bundle\/([a-f0-9]{64})\/$/,
  )?.[1];
}

export function poseModelUrl() {
  const base = publicAssets();
  const url = new URL("models/movenet/model.json", base);
  // TensorFlow.js propagates this query to the relative weight shards.
  const digest = bundleDigest(base);
  if (digest) url.searchParams.set("v", digest);
  return url.href;
}

export function handWorkerUrl() {
  const url = new URL("/workers/hands.js", location.origin);
  const digest = bundleDigest(publicAssets());
  if (digest) url.searchParams.set("bundle", digest);
  return url;
}
