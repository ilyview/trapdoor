/**
 * Can this browser draw the 3D board? A throwaway canvas asks for a WebGL context and
 * gives it straight back. Tiny on purpose: the Drill screen imports it statically,
 * three.js only arrives with the 3D board itself.
 */
export function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** The one line shown when the 3D option is off for want of WebGL. */
export const NO_WEBGL_NOTE = '3D needs WebGL — 2D board is active';
/** The one line shown when the 3D board failed to start and Drill fell back to 2D. */
export const FALLBACK_NOTE = '3D board could not start — 2D board is active';
