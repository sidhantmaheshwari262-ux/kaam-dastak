/** Self-contained demo mode (used for the hosted web preview): data lives in this browser only,
 *  seeded with fictional records, and no server is contacted. The Android app uses the live backend. */
export const LOCAL_DEMO = import.meta.env.VITE_LOCAL_DEMO === 'true' || import.meta.env.MODE === 'singlefile';
