// Only Vite output used by the client is routable. Source maps and arbitrary
// files in dist/assets stay private.
const assetTypes = [
  [/^index-[\w-]+\.css$/, 'text/css'],
  [/^(?:index|clay|three)-[\w-]+\.js$/, 'text/javascript'],
  [/^(?:room|vs|trophy)-[\w-]+\.webp$/, 'image/webp'],
  [/^(?:plus-jakarta-sans|fredoka|ibm-plex-mono)-[\w-]+\.woff2$/, 'font/woff2'],
] as const;

export function webAssetType(name: string) {
  return assetTypes.find(([pattern]) => pattern.test(name))?.[1];
}
