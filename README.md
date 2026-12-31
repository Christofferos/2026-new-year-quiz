# 🎆 Nyårsquiz 2026 - Kriss

A Kahoot-style party quiz. A big screen (TV/laptop) runs the game, and each team answers on a phone by scanning a QR code.
It's plain HTML/JS with no build step and no server of its own, so it runs on **GitHub Pages**.

Question types: multiple choice (with text or pictures), true/false, slider (time/weight), put-in-order, and pin-on-a-map. On a picture question, teams drop a pin on the photo they pick.

Party challenges:

- **Pin by distance** (`map` with `halfPointsAt`): the closer the pin, the more points. Lines and distances show on the big screen.
- **Compass** (`compass`): point the phone at a landmark and lock. Phones without a compass get an arrow to turn by finger.
- **Stopwatch** (`stopwatch`): stop a hidden clock at the target time.
- **Shake the champagne** (`shake`): first full bottle pops. Phones without a motion sensor tap instead.
- **Casino** (`wager: true` on a question): teams bet up to half their points before they see it.
- **Prizes**: before the podium, side prizes go to the fastest correct answer, the pin furthest off on the map and the team that bet the largest share of its points. Ties share the prize.
- **Overtakes**: on the score screen the rows change places, the crowd cheers and the names of climbers in the top 5 rain down, highest score first.
- **Cheers**: teams can send champagne emojis to the big screen while the scores are shown.

## How it works

- `host.html` is the big screen. It shows a QR code and a 4-letter room code. Press **Starta quizet**.
- `play.html` is the team phones. Scan the QR code, enter a team name and play.
- Phones connect straight to the host browser over WebRTC using [PeerJS](https://peerjs.com). The free public PeerJS server only introduces them to each other.
- If a phone refreshes, it rejoins and keeps its points. If the host page refreshes, choose **Fortsätt där vi var** and the phones reconnect on their own.
- Host keys: `Enter`, `Space` or `→` = next, `M` = sound on/off.
- Music and sound effects play on the big screen only. They are generated in [`js/sound.js`](js/sound.js), so there are no audio files. Browsers stay silent until someone clicks: press **Tryck för ljud** in the lobby.

## Edit the questions

Everything lives in [`js/questions.js`](js/questions.js). The comments at the top explain each type.
Add `practice: true` to a question to make it a warm-up: its points are shown but don't count, and it's left out of the question numbering.
To use a photo instead of the emoji, put it in `assets/` and add for example `image: 'assets/bild.jpg'` to a question.

Set `place` to where the party is (used for the compass answer) and `intro` to change the opening animation text.

> The compass and shaking need **HTTPS**, so they only work on the published page, not over plain `http://` on your local network. iPhones ask for motion access when a team joins: tap **Tillåt**.

## Deploy to GitHub Pages

### Option A: in the browser only (no git needed)

1. Go to <https://github.com/new>, name the repo e.g. `2026-new-year-quiz`, choose **Public**, and click **Create repository**.
2. On the empty repo page, click **uploading an existing file**.
3. Drag in **everything inside** the `2026-new-year-quiz` folder (`index.html`, `host.html`, `play.html`, and the `css`, `js` and `assets` folders), then click **Commit changes**.
4. Go to **Settings → Pages**. Under _Build and deployment_, choose **Deploy from a branch**, branch **dev** (or **main** if you uploaded in the browser), folder **/ (root)**, then click **Save**.
5. Wait 1–2 minutes and refresh. The address appears at the top: `https://<your-username>.github.io/2026-new-year-quiz/`

### Option B: with git from the terminal

```powershell
cd 2026-new-year-quiz
git remote add origin https://github.com/<your-username>/2026-new-year-quiz.git
git push -u origin dev
```

Then do step 4 above (Settings → Pages).

> Pages on a **private** repo needs a paid GitHub plan. Use a public repo. The answers are in `js/questions.js`, so a curious guest could look them up there, but they'd have to go looking.

## At the party

1. Open `https://<your-username>.github.io/2026-new-year-quiz/host.html` on the laptop connected to the TV. Go full screen with `F11`.
2. Teams scan the QR code. Their phones should be on the **same Wi-Fi** as the laptop. That's the most reliable setup.
3. Press **Starta quizet** once all teams show up in the list.

**Test run beforehand:** open `host.html` on your computer and `play.html` on your phone, and play a few questions.

## Run locally

```powershell
cd 2026-new-year-quiz
python -m http.server 8000
```

Open <http://localhost:8000/host.html>. To join from a phone, the site has to be online, so use the GitHub Pages address.
