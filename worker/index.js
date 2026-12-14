// Static asset worker: the chess game is a prebuilt Vite bundle in dist/.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
