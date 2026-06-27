# 📱 Publishing Rail Rush on Streamlit (play on your phone)

The game itself is just HTML/JS, but wrapping it in **Streamlit** gives you a free public
URL you can open on any phone — no app store, no install. `streamlit_app.py` embeds the
game full-screen and mobile-friendly.

---

## Option A — Run locally first (test on your phone over Wi-Fi)

```powershell
cd subway_runner
python -m pip install -r requirements.txt
python -m streamlit run streamlit_app.py
```

- It opens at <http://localhost:8501> on this PC.
- To play on your **phone on the same Wi-Fi**, Streamlit also prints a *Network URL*
  like `http://192.168.x.x:8501` — open that on your phone's browser.

---

## Option B — Publish to Streamlit Community Cloud (free public URL) ✅

This is the real "publish so I can use it anywhere on mobile" path.

### 1. Put this folder on GitHub
Create a repo (e.g. `rail-rush`) and push the `subway_runner` contents so the repo root
contains `streamlit_app.py`, `index.html`, `style.css`, `game.js`, `requirements.txt`.

```powershell
cd subway_runner
git init
git add .
git commit -m "Rail Rush endless runner + Streamlit wrapper"
git branch -M main
git remote add origin https://github.com/<your-username>/rail-rush.git
git push -u origin main
```

### 2. Deploy
1. Go to <https://share.streamlit.io> and sign in with GitHub.
2. Click **Create app** → **Deploy a public app from GitHub**.
3. Pick your repo, branch `main`, main file `streamlit_app.py`.
4. Click **Deploy**. After ~1 minute you get a URL like
   `https://rail-rush.streamlit.app`.

### 3. Play on mobile
Open that URL on your phone, tap **▶ PLAY**, and use the on-screen ◀ ▲ ▼ ▶ buttons
or swipe. Add it to your home screen for an app-like icon
(Share → *Add to Home Screen*).

---

## Mobile-friendliness built in

- Touch controls: **swipe** (left/right = lane, up = jump, down = roll) **+ on-screen buttons**.
- The game iframe fills the screen using `100svh/100dvh`, so it isn't cut off by the
  mobile browser's address bar.
- Streamlit's menu/header/padding are hidden for a clean full-screen feel.
- Zoom/scroll are locked so gestures only drive the game.

> Tip: landscape orientation gives a wider track and feels best.
