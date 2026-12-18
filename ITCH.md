# itch.io — Chess 3D

The game is a normal website, so itch.io can host it as an **HTML game**.
itch.io runs the game inside a small window, and it serves the files from a
sub-folder. That is why this upload uses its own build:

    npx vite build --base=./ --outDir dist-itch

The `--base=./` part makes every file link relative (`./assets/...`). The normal
site build keeps `/assets/...`, which would break on itch.io.

Then the zip (index.html must sit at the top of the zip, not in a folder):

    cd dist-itch && zip -qr ../chess-3d-itch.zip .
    cd .. && unzip -l chess-3d-itch.zip | head

`chess-3d-itch.zip` is ready to upload. Rebuild it after every change.

The service worker (`sw.js`) is not registered in this build, so a cached copy
can never show an old version on itch.io.

## Page theme (colors that match the game)

On your game page, click **Edit theme**. The editor opens on the left side.
These colors come from the game itself: dark room, cream text, gold keys.

Copy each value into the box, then click **Save** at the bottom left.

| Theme field | Value | Why |
| --- | --- | --- |
| BG | `#05070b` | The dark room behind the board |
| BG 2 | `#0d131c` | The content column, a little lighter than BG |
| Text | `#eef2f8` | Cream white, like the move list |
| Link | `#e2bd7e` | The gold of the game keys |

Then open **More options…** under the color fields and fill these:

| Theme field | Value |
| --- | --- |
| BG 2 Alpha | `1` (solid, so the text always reads) |
| Buttons | `#e2bd7e` |
| Button text | `#101418` |
| Headers | `#e2bd7e` |
| Border | `#2a3342` |

Text and font:

- **Font**: `Inter` (the game uses Inter). `Lato` also looks fine.
- **Header font**: `Cinzel`. It is a wide, classic font that fits a chess set.
- **Size**: `Large` (easy to read on a phone).

Layout:

- **Screenshots**: `Auto`. itch.io hides the sidebar when the game is on the
  page, so the game gets the full width.

Images (all optional):

- **Banner**: skip it for now. A banner replaces your title with a picture, so
  the picture must already have the words "Chess 3D" in it.
- **Background**: a dark picture only, for example the wood table. Keep it very
  dark, or the text gets hard to read.
- **Embed BG**: `#05070b`. This is the colour behind the game window while it
  loads.

After you save, check the page on your phone. If the text is hard to read,
set BG 2 back to `#0d131c` and BG 2 Alpha to `1`.

## Files to use on itch.io

- Upload: `chess-3d-itch.zip`
- Cover image: `shots/itch/cover-630x500.png` (exactly 630×500). It is a cut of
  the game board with the title and the red glowing king in check.
- Screenshots: `shots/store/play/01-menu.png` down to `06-settings.png`.

## First upload: create the page (detailed)

Start here: `https://itch.io/game/new`. The title of the page is
**Create a new project**. The right side holds the cover and the screenshots.
The left side holds the text and the file.

### Left side of the page, from the top

1. **Title** — type `Chess 3D`. (You did this.)
2. **Project URL** — keep `da-goattmp3.itch.io/chess-3d`. This is the address
   players open. If the name is taken, add a number, for example `chess-3d-web`.
3. **Short description or tagline** — copy this line:

       A 3D chess game with hand-made pieces on a wooden board. Play a friend or the computer, on a phone or a computer, in your browser.

4. **Classification** — `Games`. (You did this.)
5. **Kind of project** — you have `Downloadable`. Click it and pick **HTML**.
   This is the important one. `Downloadable` makes a page with a download
   button only. `HTML` makes a page that runs the game in the browser.
   After you pick HTML, the page also removes the yellow warning at the top.
6. **Release status** — `Released`. (You did this.)
7. **Pricing** — click **No payments**. Your game is free, and you then do not
   need a payment account. (`$0 or donate` also works, but it asks for a
   payment setup.)

### Right side of the page

8. **Upload Cover Image** — click the red key and pick
   `shots/itch/cover-630x500.png`. Size must be 630×500. You can move the
   small box on the picture to choose the cut. Click **Save** in that window.
9. **Screenshots** — click **Add screenshots** and pick these six files from
   `shots/store/play/`. Pick them in this order, because itch.io shows number 1
   first:

       03-check.png, 02-board.png, 04-space.png, 05-setup.png, 06-settings.png, 01-menu.png

   After the upload, open the **Edit** key in the screenshot list to add a
   caption from the table below. If the order is wrong, drag the pictures.

### Below the pricing, scroll down

10. **Uploads** — click the red **Upload files** key. Pick `chess-3d-itch.zip`.
    Wait for the bar to finish. A box appears with the file name
    `chess-3d-itch.zip` and its size (about 700 KB).
11. In that box, tick **This file will be played in the browser**.
12. New fields appear. Set them like this:
    - **Embed options**: `Embed in page`
    - **Viewport dimensions**: width `1280`, height `800`
    - **Mobile friendly**: tick it (the game works on a phone)
    - **Fullscreen button**: tick it
    - **Automatically start on page load**: leave it empty (audio needs one tap)
13. **Genre** — `Board Game`.
14. **Tags** — type these one by one, then press Enter or the plus key:
    `chess`, `3d`, `board-game`, `strategy`, `singleplayer`, `two-player`,
    `free`, `mobile`. itch.io allows 10 tags.
15. **Description** — scroll to the big text box and paste the text from the
    section **Page text** lower in this file.
16. **Visibility & access** — click **Draft** for now. Only you can open the
    page. You can change it to **Public** later, after you test the game.
17. Click the red **Save & view page** key at the bottom.
18. Click **Run game**, or **Play**, on the page. Make one move. Check the
    sound, the menu, **Saved games** and **Share card**.
19. When all is good: click **Edit game**, set **Visibility & access** to
    **Public**, and click **Save**. Now players can find the page.

If a field from this list is not on your page, skip it. itch.io changes the
page now and then.

## Update the game on itch.io (step by step)

Use this when the page is already live and you have a new zip.

1. Get the new zip: run `npm run build:itch` in the project, then download
   `chess-3d-itch.zip`. Use the file from this task.
2. Open `https://itch.io/dashboard` and log in.
3. Click your game (`Chess 3D`) in the list. The game page opens.
4. Click **Edit game** at the top right.
5. Stay on the **Uploads** tab. Do not make a new project.
6. Find the box that holds the old zip. It is the box with the
   **Download** and **Delete** keys at the bottom.
7. Click **Delete** on that box. A question appears. Click **OK**.
   (You can also keep both boxes, but the newest file must be the one that
   runs. To be safe, delete the old one.)
8. Click **Upload files** and pick the new `chess-3d-itch.zip`.
9. Wait for the bar to reach 100%. The new box appears and the file size shows.
10. In the new box, tick **This file will be played in the browser**.
    Set **Embed size** to **1280 × 800** (this is the phone-and-computer size).
11. Scroll down. The **Cover image** is still there, so you do not need to add it
    again. Add a screenshot only if you changed the game look.
12. Click **Save & view page** at the bottom.
13. On the game page, click **Run game**. The new version opens.
14. Test it: start a game, make one move, open the menu, and click
    **Saved games**. The list must show your game. End a game and click
    **Share card**.
15. If something is wrong, click **Edit game** again and upload the old zip.
    The old zip still works, so you can go back.

Note: itch.io can keep the old page in its cache for a short time. Press
**Ctrl + F5** (or pull down on the phone) if you still see the old game.

## Fields on the project page

Copy the right side into the itch.io box. Leave the rest as it is.

| itch.io field | What to put |
| --- | --- |
| Title | `Chess 3D` |
| Project type | `HTML` |
| "This project will be played in the browser" | tick it |
| Kind of project | `Game` |
| Release status | `Released` |
| Pricing | `No payments` (free) |
| Genre | `Board Game` |
| Tags | `chess`, `3d`, `board-game`, `strategy`, `singleplayer`, `two-player`, `free`, `mobile` |
| Short description / tagline (max 200) | see below |
| Screenshots | the six files below, in this order |
| Cover image | `shots/itch/cover-630x500.png` |
| Embed size | `1280 × 800` (or leave on "default") |

Short description (copy this):

    A 3D chess game with hand-made pieces on a wooden board. Play a friend or the computer, on a phone or a computer, in your browser.

## Page text (copy this into the description box)

    Chess 3D puts a chess set on a table in front of you. The pieces are made by hand, the board is wood, and every capture has its own animation.

    Play it right here in your browser. Nothing to install. No account. No ads.

    PLAY YOUR WAY
    · Three computer levels: Easy, Medium, Hard
    · Two players on one screen
    · Play White, Black, or a random side
    · Clocks: no limit, 5 minutes, 10 minutes, or 3+2

    MAKE IT YOURS
    · Four looks: Wood Study, Marble Hall, Neon Arcade, and Space
    · Classic or modern pieces
    · Pick your own light and dark square colours
    · Graphics quality, shadow quality, camera speed, and auto-rotate

    HELP WHEN YOU NEED IT
    · The king glows red when it is in check
    · The last move is marked on the board
    · Move dots, a hint button, and unlimited undo
    · Move list in chess notation, plus captured pieces

    YOUR GAMES STAY
    · A game is saved after each move
    · Up to eight games wait in the Saved games list
    · After a game, tap Share card to keep a picture of the final board

    TALK TO ME
    · Discord: https://discord.gg/DFTZ9j8dYc
    · Or use Feedback inside the game to send me a note

    Works on a phone and on a computer. Turn the phone sideways for a wider board.

    Made by DaGoatt, a first-year student. Free to play.

## Screenshots to upload

Upload them in this order. itch.io shows the first one first, so the menu goes
last. Drag them into the order below if the upload puts them somewhere else.

| Order | File | Caption |
| --- | --- | --- |
| 1 | `shots/store/play/03-check.png` | The king glows red when it is in check. |
| 2 | `shots/store/play/02-board.png` | A game after 8 moves. The last move is marked. |
| 3 | `shots/store/play/04-space.png` | The Space theme. |
| 4 | `shots/store/play/05-setup.png` | Pick the opponent, your side and the clock. |
| 5 | `shots/store/play/06-settings.png` | Themes, piece style and square colours. |
| 6 | `shots/store/play/01-menu.png` | The start menu. Your saved games wait here. |

The files are 1080×1920. itch.io accepts that size, and it shows them in a
phone-shaped frame on the page.

## Before you press "Save & view page"

- The game must be played in the browser: tick **"This file will be played in the browser"**
  when you upload `chess-3d-itch.zip`.
- Open the page on your own phone and play one move. Check that the board shows
  and that the sound works after the first tap.
- The Discord key opens a new tab. Some browsers block that inside the itch.io
  window. The Feedback key still sends the message, so it works either way.
- Rebuild the zip after every change to the game, then upload it again on the
  same project page and keep the same box ticked.
