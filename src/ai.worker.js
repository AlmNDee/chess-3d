import { chooseMove } from './ai.js';

self.onmessage = (event) => {
  const { requestId, state, level, kind } = event.data || {};
  let move = null;
  try {
    move = chooseMove(state, level);
  } catch (error) {
    move = null;
  }
  self.postMessage({ requestId, move, kind });
};
