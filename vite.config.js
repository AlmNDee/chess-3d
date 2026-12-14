import { defineConfig } from 'vite';

// Cloudflare Web Analytics. The site token is public (it is in the page), but it
// is kept out of the repo: the build reads it from the CF_ANALYTICS_TOKEN env var.
// The phone app build (vite build --mode app) leaves the beacon out: the app runs
// from the device, not from a web address, so the beacon cannot report it.
const CF_TOKEN = (process.env.CF_ANALYTICS_TOKEN || '').trim();
let warned = false;

function cloudflareAnalytics(enabled) {
  return {
    name: 'cloudflare-analytics',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!enabled) return html;
        if (!CF_TOKEN) {
          if (!warned) {
            warned = true;
            console.warn('[cloudflare-analytics] CF_ANALYTICS_TOKEN is not set, so the page has no analytics beacon.');
          }
          return html;
        }
        return {
          html,
          tags: [
            {
              tag: 'script',
              attrs: {
                defer: true,
                src: 'https://static.cloudflareinsights.com/beacon.min.js',
                'data-cf-beacon': JSON.stringify({ token: CF_TOKEN }),
              },
              injectTo: 'head',
            },
          ],
        };
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [cloudflareAnalytics(mode !== 'app')],
  build: {
    rollupOptions: {
      output: {
        // three.js is the biggest file by far. Keeping it in its own chunk lets
        // the browser fetch it beside the game code and keep it cached on later
        // visits, while the start menu needs neither of them.
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
}));
