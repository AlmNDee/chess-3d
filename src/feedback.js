// Player feedback. The menu has a Feedback screen; this file decides where the
// message goes. Fill in `endpoint` with a Discord webhook URL and every Send
// arrives in that channel. FEEDBACK.md has the steps.
export const FEEDBACK = {
  // Discord webhook URL. This is the live channel for player messages.
  // Server settings > Integrations > Webhooks > New webhook > Copy Webhook URL.
  endpoint: 'https://discord.com/api/webhooks/1582083501623091331/5bTCDYJijPQEFVexr7-EmBONE1RyWg6N-rP6UwEt0uBWsnombO4dekndJZP3MZZ7zc5a',
  // Your email. Used only when endpoint is empty; opens the player's mail app.
  email: '',
  // Your Discord server invite, for example https://discord.gg/abcd1234.
  // The start menu shows a Discord button when this is filled in.
  discord: 'https://discord.gg/DFTZ9j8dYc',
  reddit: '',
};

const MAX_LENGTH = 1900; // Discord rejects a longer message.

function buildMessage({ text, rating, name, context }) {
  const lines = [];
  if (rating) lines.push(`Rating: ${rating}/5`);
  if (name) lines.push(`Name: ${name}`);
  lines.push('');
  lines.push(text);
  if (context) {
    lines.push('');
    lines.push(`-- ${context}`);
  }
  return lines.join('\n').slice(0, MAX_LENGTH);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (typeof document === 'undefined') return false;
    // Older browsers and some WebViews need the old way.
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

// Post with a time limit, so "Sending..." cannot hang on a weak phone signal.
async function post(url, body) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Returns 'sent', 'email', 'copied' or 'failed'.
export async function sendFeedback({ text, rating, name, context }) {
  const message = buildMessage({ text, rating, name, context });

  if (FEEDBACK.endpoint) {
    const isDiscord = /discord(app)?\.com\/api\/webhooks/.test(FEEDBACK.endpoint);
    let res;
    try {
      res = await post(
        FEEDBACK.endpoint,
        isDiscord
          ? // allowed_mentions stops a player from pinging everyone.
            { content: message, allowed_mentions: { parse: [] } }
          : { message, _subject: 'Chess 3D feedback' },
      );
    } catch {
      throw new Error('No connection. Please try again.');
    }
    if (!res.ok) {
      throw new Error(
        res.status === 429
          ? 'Too many messages just now. Please try again in a minute.'
          : `The message did not send (${res.status}). Please try again.`,
      );
    }
    return 'sent';
  }

  if (FEEDBACK.email) {
    const subject = encodeURIComponent('Chess 3D feedback');
    window.location.href = `mailto:${FEEDBACK.email}?subject=${subject}&body=${encodeURIComponent(message)}`;
    return 'email';
  }

  return (await copyText(message)) ? 'copied' : 'failed';
}
