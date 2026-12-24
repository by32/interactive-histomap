/// <reference types="vite/client" />
/** Filled in by vite.config.ts: a mark made from the contents of each file, by its path under public/thermopylae */
declare const __ASSET_MARKS__: Record<string, string>

/**
 * The address of a model or texture in public/thermopylae, marked with what is
 * in it. A browser that still keeps last week's file then never gives it to
 * this week's page: old soldiers do not fit a new rig, and the page would fall
 * back on the plain primitive figures.
 */
export const asset = (path: string) => `${import.meta.env.BASE_URL}thermopylae/${path}?v=${__ASSET_MARKS__[path]}`
