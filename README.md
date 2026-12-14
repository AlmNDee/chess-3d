# Chess 3D

A 3D chess game with hand-made pieces on a wooden board. Play a friend or the
computer, on a phone or a computer, in your browser.

## Play the live game

- **itch.io:** https://da-goattmp3.itch.io/chess-3d
- **Web (hosted):** https://chess-3d-4iwd9i.freebuff.site

## What is in the game

- Three computer levels: Easy, Medium, Hard
- Two players on one screen
- Four looks: Wood Study, Marble Hall, Neon Arcade, Space
- Clocks, undo, hint, move list in chess notation
- A game is saved after each move; up to eight games wait in the menu
- Share card after a game: a picture of the final board and the result

## Run it on your computer

```
npm install
npm run dev
```

Open the address that the command prints.

## Build

```
npm run build        # normal website into dist/
npm run build:itch   # itch.io build into dist-itch/ and chess-3d-itch.zip
npm test             # chess rules and notation tests
```

The itch.io build uses relative file links (`--base=./`), because itch.io serves
the game from a sub-folder.

## Store and release notes

- [ITCH.md](ITCH.md): itch.io page text, cover, screenshots, theme, upload steps
- [STORE.md](STORE.md): Play Store and App Store text
- [APP.md](APP.md): phone app build with Capacitor
- [FEEDBACK.md](FEEDBACK.md): feedback key and Discord

## Licence

See [LICENSE](LICENSE). Made by DaGoatt.
