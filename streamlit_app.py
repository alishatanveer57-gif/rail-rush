"""
Rail Rush — Streamlit wrapper.

Embeds the pure-HTML5 canvas game inside a Streamlit page so it can be deployed
to Streamlit Community Cloud and played on a phone. The game's own files
(index.html / style.css / game.js) stay the single source of truth — this script
just inlines them into one document and renders it full-screen.
"""

from pathlib import Path
import streamlit as st
import streamlit.components.v1 as components

HERE = Path(__file__).parent

st.set_page_config(
    page_title="Rail Rush",
    page_icon="🚆",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Strip Streamlit's chrome/padding and force the game iframe to fill the
# device screen. `100svh`/`100dvh` track the *small/dynamic* viewport so the
# canvas isn't hidden behind a mobile browser's address bar.
st.markdown(
    """
    <style>
      #MainMenu, header, footer {visibility: hidden;}
      .stApp {background: #0a0e1a;}
      .block-container {
        padding: 0 !important;
        margin: 0 !important;
        max-width: 100% !important;
      }
      /* The embedded game iframe -> full viewport, no scroll. */
      .stApp iframe {
        width: 100% !important;
        height: 100svh !important;
        height: 100dvh !important;
        border: none !important;
        display: block;
      }
      .element-container, [data-testid="stVerticalBlock"] {gap: 0 !important;}
    </style>
    """,
    unsafe_allow_html=True,
)


def build_game_html() -> str:
    """Inline style.css and game.js into index.html so it renders as one doc."""
    html = (HERE / "index.html").read_text(encoding="utf-8")
    css = (HERE / "style.css").read_text(encoding="utf-8")
    js = (HERE / "game.js").read_text(encoding="utf-8")

    html = html.replace(
        '<link rel="stylesheet" href="style.css">',
        f"<style>\n{css}\n</style>",
    )
    html = html.replace(
        '<script src="game.js"></script>',
        f"<script>\n{js}\n</script>",
    )
    return html


# height is the declared component size; the CSS above overrides the real
# iframe element to 100svh/dvh, so this just needs to be a sensible fallback.
components.html(build_game_html(), height=900, scrolling=False)
