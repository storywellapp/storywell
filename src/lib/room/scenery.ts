/**
 * The 3D library is large, and only a browser can use it. It is fetched here and
 * nowhere else, when somebody asks to see something in 3D, and is left out of
 * the program that runs on the server.
 */
const elsewhere = () => Promise.reject(new Error('Only a browser can show things in 3D.'));

export const forWalking = (): Promise<typeof import('./scene/walk.ts')> => (import.meta.env.SSR ? elsewhere() : import('./scene/walk.ts'));
export const forScans = (): Promise<typeof import('./scene/scan.ts')> => (import.meta.env.SSR ? elsewhere() : import('./scene/scan.ts'));
