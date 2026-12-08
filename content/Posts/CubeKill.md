---
title: "Cube Kill"
date: 2025-11-27
description: "Play CubeKill, a multiplayer game that runs in your browser."
showToc: false
TocOpen: false
draft: false
hidemeta: false
comments: false
author: "Carlos Nunez"
searchHidden: false
disableShare: true
---


{{< rawhtml >}}
<div class="game-callout" role="note">
  <div class="game-callout__top">
    <div class="game-callout__badge">🎮 Game</div>
    <div class="game-callout__title">CubeKill</div>
    <div class="game-callout__desc">
      Fast, chaotic, multiplayer vibes — jump in and play in your browser.
    </div>
  </div>

  <div class="game-callout__actions">
    <a class="game-callout__btn" href="https://cubekill.onrender.com" target="_blank" rel="noopener noreferrer">
      ▶ Play my game
    </a>
    <a class="game-callout__link" href="https://cubekill.onrender.com" target="_blank" rel="noopener noreferrer">
      cubekill.onrender.com
    </a>
  </div>
</div>

<section class="game-demo" aria-label="CubeKill offline demo">
  <h2 class="game-demo__title">Try it here: offline demo</h2>
  <p class="game-demo__note">
    This is an offline simulation of CubeKill running right in this page, against a bot opponent.
    The real game needs two players, so grab a friend and use the link above for live multiplayer.
  </p>
  <div class="game-demo__frame">
    <iframe src="/games/cubekill/" title="CubeKill offline demo against a bot" loading="lazy" allow="fullscreen"></iframe>
  </div>
  <p class="game-demo__help">
    Click play, pick any color, then <strong>host</strong> or <strong>join</strong>.
    Arrow keys move, the mouse aims, click to shoot.
    <a href="/games/cubekill/" target="_blank" rel="noopener">Open full screen</a>
  </p>
</section>

<style>
  .game-callout{
    border: 1px solid rgba(255,255,255,.12);
    background: rgba(255,255,255,.04);
    border-radius: 16px;
    padding: 16px;
    margin: 18px 0;
  }
  .game-callout__badge{
    display:inline-block;
    font-size: 12px;
    letter-spacing: .08em;
    text-transform: uppercase;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid rgba(255,255,255,.14);
    opacity: .9;
  }
  .game-callout__title{
    margin-top: 10px;
    font-size: 22px;
    font-weight: 700;
    line-height: 1.2;
  }
  .game-callout__desc{
    margin-top: 6px;
    opacity: .85;
    line-height: 1.45;
  }
  .game-callout__actions{
    display:flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
  }
  .game-callout__btn{
    display:inline-flex;
    align-items:center;
    justify-content:center;
    padding: 10px 14px;
    border-radius: 12px;
    font-weight: 700;
    text-decoration: none;
    border: 1px solid rgba(255,255,255,.18);
    background: rgba(255,255,255,.10);
    transition: transform .12s ease, background .12s ease, border-color .12s ease;
  }
  .game-callout__btn:hover{
    transform: translateY(-1px);
    background: rgba(255,255,255,.14);
    border-color: rgba(255,255,255,.26);
  }
  .game-callout__link{
    opacity: .8;
    text-decoration: none;
    border-bottom: 1px dashed rgba(255,255,255,.35);
  }
  .game-callout__link:hover{
    opacity: 1;
  }
  .game-demo{ margin: 24px 0; }
  .game-demo__title{ margin: 0 0 6px; font-size: 20px; }
  .game-demo__note, .game-demo__help{ opacity: .85; line-height: 1.45; margin: 6px 0; }
  .game-demo__frame{
    position: relative;
    width: 100%;
    max-width: 100%;
    aspect-ratio: 16 / 9;
    min-height: 320px;
    border: 1px solid rgba(255,255,255,.14);
    border-radius: 14px;
    overflow: hidden;
    background: #dcdcdc;
  }
  .game-demo__frame iframe{
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
  }
</style>
{{< /rawhtml >}}
