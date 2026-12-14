/**
 * dsh-ease-of-use-mod, node half.
 *
 * The feature is entirely browser-side: the model navigator registers into
 * Client slots from `./client.js`, declared through `dsh.client` in
 * package.json. This empty apply exists only so the row appears in the
 * Loader and Plugin Manager.
 */

/** Host plugin body — no host-side behaviour for this surface plugin. */
export function apply() {}
