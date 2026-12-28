// A standalone browser is synthetic by default and loads no third-party SDK.
// Only Telegram's Serverless hosting needs the official SDK when not injected.
// The backend remains responsible for authorization; no client flag grants access.
if (location.hostname.endsWith('.tgcloud.ai') && !window.Telegram?.WebApp) {
  await new Promise(resolve => {
    const sdk = document.createElement('script');
    sdk.src = 'https://telegram.org/js/telegram-web-app.js';
    sdk.onload = sdk.onerror = resolve;
    document.head.append(sdk);
  });
}
await import('./app.js');
