// Set only after validating your own public endpoint(s) and the platform's no-redirect/SSRF behavior.
export const ownerId = 0;
export const liveEnabled = false;
// An explicit operator gate after testing redirect behavior with a controlled canary.
export const networkReviewed = false;
// Exact allowlist; UI-created URLs cannot be fetched unless configured by the operator.
export const allowedUrls = [];
export const appUrl = '';
