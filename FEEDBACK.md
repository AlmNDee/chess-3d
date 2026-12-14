# Feedback — where players write to you

The game has a **Feedback** screen in the start menu. A player can give 1 to 5
stars, write a message, add a name if they want, and press Send.

The message goes to the place you choose in `src/feedback.js`. That file has
three settings:

```js
export const FEEDBACK = {
  endpoint: '', // Discord webhook URL — the live channel for player messages
  email: '',    // your email, used only when endpoint is empty
  discord: '',  // your server invite — shows a Discord button in the menu
  reddit: '',   // optional link shown under the message box
};
```

When `discord` has a server invite (for example `https://discord.gg/abcd1234`),
the start menu shows a **Discord** button. A click opens your server in a new
tab, or in the Discord app on a phone. The Feedback screen also shows the link.
Leave `discord` empty and the menu button stays hidden.

**The chosen place is Discord.** Fill in `endpoint` with a webhook URL, run
`npm run build` and deploy. Until then, Send copies the message to the clipboard
and tells the player to send it to you. Nothing else needs to change: the game
already posts the message, shows "Thank you. Your message is with me." on
success, and shows a plain error if the network is down.

## Where to receive the messages

### 1. Discord server — the chosen place (free, no message limit)

Players can talk to each other, you see every message at once, and you can pin
the fixes you make. A webhook sends the feedback straight into a channel, with
no mail app and no monthly limit.

1. Make a free Discord account and a server (for example "Chess 3D").
2. Add a channel called `#feedback`.
3. Channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.
4. Paste that URL into `endpoint` in `src/feedback.js`.
5. Make an invite that never expires: Server settings → Invites → New invite →
   Expire: Never. Paste it into `discord` so the menu shows a Discord button.

The webhook URL is public in the page, so a person who reads the code could
send junk. Keep the channel to members only, and delete junk by hand. The game
sends messages with mentions turned off, so a player cannot ping `@everyone`,
and it cuts a very long message at 1900 characters.

### 2. Email — the simplest (free)

Set `email` to your address. Send opens the player's mail app with the message
already written. The player still has to press send there.

### 3. Formspree — form to email, no mail app (free plan)

Formspree takes a POST from a web page and emails it to you. The free plan
allows 50 messages a month.

1. Sign up at formspree.io and make a form.
2. Copy the form endpoint, for example `https://formspree.io/f/abcdwxyz`.
3. Paste it into `endpoint` in `src/feedback.js`.

### 4. Google Form — no code at all (free)

Make a form with one long-answer question, then put the link in `discord` or
`reddit` in `src/feedback.js` (the panel shows it as a link). Answers collect in
a Google Sheet. This is the easiest to set up, but the player leaves the game to
write.

### 5. Reddit (free)

Post the game in r/chess, r/playmygame or r/IndieGaming and read the comments.
Put your post link in `reddit` so the panel shows it.

### 6. Store reviews (free)

After you publish, Google Play and the App Store reviews are the main place
players write. Read them each week. You can reply to them.

### 7. Telegram group (free)

A simple group chat. Make a group, turn on "Invite links", and put the link in
`discord` (the panel shows it as a link).

## If you want a real chat bubble on the page

The panel above is a message box, not a live chat. If you want a bubble in the
corner where players chat with you in real time, use a free chat widget:

- **Tawk.to** — free, unlimited agents, one script tag.
- **Crisp** — free plan with one seat, one script tag.

Both need an account. Add the script tag to `index.html` and skip the app build
(`vite build --mode app`), because a chat widget needs a network connection.

## What the message contains

- The stars, if the player picked any.
- The name, if the player typed one.
- The message.
- A short line with the theme, the opponent and the screen size, so you can
  repeat the problem.

Nothing else is sent. The privacy page says this.
