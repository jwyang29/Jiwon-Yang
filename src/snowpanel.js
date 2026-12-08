// Snow and drawing panel, development only.
//
// main.js imports this behind `import.meta.env.DEV`, so it is never bundled
// into a production build and never reaches jiwon-yang.com. Its sibling
// colorpanel.js does the same job for the summer pool.
//
// Everything here is a number you can only judge by looking at it: how grainy
// snow has to be before it stops reading as paper, how deep a line has to cut
// before it reads as drawn rather than painted on. Reload-and-guess is a bad
// way to find those, so the sliders write straight into the live uniforms and
// Copy values hands back the two edits that make the setting permanent.

const DEFAULTS = {
  cover: 1.27, bank: 2.60, bankEdge: 0.52, midSnow: 0.26,
  dust: 0.262, erase: 0.91, feather: 0.45, rim: 0.75, ragged: 0.90,
  crack: 0.55, sparkle: 0.16, iceAlpha: 0.66,
  drawWide: 0.260, drawFine: 0.290, drawSpeed: 0.0110, drawDepth: 0.84,
};

// key, label, min, max, step, decimals, and which uniform it drives (if any)
const ROWS = [
  ['bank',      '눈 띠 폭',    0,     8.00,  0.05,   2, 'uBank'],
  ['bankEdge',  '띠 경계 불규칙', 0,   1.50,  0.01,   2, 'uBankEdge'],
  ['midSnow',   '가운데 먼지눈', 0,    0.80,  0.01,   2, 'uMidSnow'],
  ['cover',     '눈 양',       0,     1.30,  0.01,   2, 'uCover'],
  ['dust',      '입자 밀도',   0.02,  0.50,  0.002,  3, 'uDustScale'],
  null,
  ['erase',     '지워지는 정도', 0,   1.00,  0.01,   2, 'uErase'],
  ['feather',   '선 번짐',     0.04,  1.60,  0.01,   2, 'uFeather'],
  ['ragged',    '가장자리 거칠기', 0,  1.60,  0.01,   2, 'uRagged'],
  ['rim',       '밀려난 눈',   0,     2.00,  0.01,   2, 'uRim'],
  null,
  ['crack',     '얼음 결',     0,     1.50,  0.01,   2, 'uCrack'],
  ['sparkle',   '얼음 반짝임', 0,     0.60,  0.005,  3, 'uSparkle'],
  ['iceAlpha',  '얼음 불투명도', 0.30, 1.00, 0.01,   2, 'uIceAlpha'],
  null,
  ['drawWide',  '선 굵기',     0.02,  0.50,  0.005,  3, null],
  ['drawFine',  '빠를 때 굵기', 0.01, 0.40,  0.005,  3, null],
  ['drawSpeed', '속도 민감도', 0,     0.05,  0.0005, 4, null],
  ['drawDepth', '쓸어내는 세기', 0.10, 1.00, 0.01,   2, null],
];

const CSS = `
#snow-panel {
  position: fixed; right: 16px; bottom: 16px; z-index: 9999;
  width: 286px; padding: 0 0 10px;
  background: rgba(20, 30, 42, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 6px;
  color: #e7eef7; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.02em; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.45);
  user-select: none;
}
#snow-panel h4 {
  margin: 0; padding: 9px 11px; font-size: 10px; font-weight: 700;
  letter-spacing: 0.16em; text-transform: uppercase; cursor: pointer;
  display: flex; justify-content: space-between; align-items: center;
  border-bottom: 1px solid rgba(255, 255, 255, 0.12); color: #a8d4ff;
}
#snow-panel.min > *:not(h4) { display: none; }
#snow-panel.min { width: 190px; padding-bottom: 0; }
#snow-panel .row { display: flex; align-items: center; gap: 8px; padding: 7px 11px 0; }
#snow-panel .row > label { flex: 0 0 82px; color: #b6c6d8; }
#snow-panel .row > .val { flex: 0 0 54px; text-align: right; }
/* min-width:0 matters: a range input carries an intrinsic minimum that would
   otherwise push the row wider than the panel and clip the value column. */
#snow-panel input[type=range] {
  flex: 1 1 auto; min-width: 0; height: 21px; margin: 0; cursor: pointer;
}
#snow-panel .note { padding: 9px 11px 0; color: #7f94ab; line-height: 1.45; }
#snow-panel .btns { display: flex; gap: 6px; padding: 10px 11px 0; }
#snow-panel button {
  flex: 1 1 auto; padding: 6px 0; font: inherit; font-weight: 700;
  letter-spacing: 0.1em; text-transform: uppercase; cursor: pointer;
  background: rgba(255, 255, 255, 0.1); color: #e7eef7;
  border: 1px solid rgba(255, 255, 255, 0.22); border-radius: 3px;
}
#snow-panel button:hover { background: rgba(255, 255, 255, 0.2); }
#snow-panel hr { margin: 10px 11px 0; border: 0; border-top: 1px solid rgba(255,255,255,0.12); }
`;

export function mountSnowPanel({ SNOW_TUNE, uniforms, scale = {}, onClear }) {
  if (document.getElementById('snow-panel')) return;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const el = document.createElement('div');
  el.id = 'snow-panel';
  el.innerHTML =
    `<h4><span>Snow</span><span data-min>\u25BE</span></h4>` +
    ROWS.map((r) => r === null ? '<hr>' : `
      <div class="row">
        <label>${r[1]}</label>
        <input type="range" min="${r[2]}" max="${r[3]}" step="${r[4]}" data-k="${r[0]}">
        <span class="val" data-v="${r[0]}"></span>
      </div>`).join('') + `
    <div class="note">
      바닥은 얼어붙은 pool이고, 눈은 전체가 아니라 화면 좌우 가장자리에 띠로 쌓입니다. 띠 폭은 화면 가장자리에서 안쪽으로 몇 유닛까지 들어오는지, 경계 불규칙은 그 띠의 경계가 직선에서 얼마나 벗어나는지입니다. 0이면 깔끔한 곡선, 올리면 눈이 혀처럼 뻗고 얼음이 만처럼 파고듭니다.<br><br>
      눈 양은 띠 안쪽의 밀도입니다. 1.3이면 띠 안은 완전히 덮이고, 낮추면 띠 안에서도 얼음이 비칩니다.<br><br>
      가운데 먼지눈은 띠 바깥 열린 얼음에 남겨둔 얇은 눈입니다. 0으로 내리면 가운데가 맨 얼음이 되지만, 쓸어낼 눈이 없어서 그 영역에는 그림을 그릴 수 없게 됩니다.<br><br>
      입자 밀도는 눈결 자체의 크기입니다. 올릴수록 결이 고와집니다. 화면 픽셀 하나에 결 하나 정도가 되는 0.08 근처가 사진에 가장 가깝고, 그보다 많이 올리면 결이 뭉개집니다.<br><br>
      밀려난 눈은 쓸고 지나간 자리 양옆에 쌓이는 양입니다. 0이면 깨끗이 지워지고, 올리면 손가락으로 민 자국처럼 테두리가 생깁니다.<br><br>
      선 번짐은 선 가운데에서 바깥으로 눈이 사라지는 거리이고, 가장자리 거칠기는 그 경계를 눈결 모양으로 뜯어냅니다. 둘은 서로 다른 일을 하므로 같이 올리면 번진 그라데이션이 결 단위로 깨집니다. 거칠기가 0이면 벡터처럼 매끈한 곡선이 됩니다.<br><br>
      얼음 결은 표면이 얼면서 생긴 균열, 반짝임은 거기 맺히는 빛입니다. 눈에 덮인 자리에서는 보이지 않고 쓸어낸 자리에서만 드러납니다. 얼음 불투명도를 내리면 얼음 밑을 지나가는 금붕어가 비칩니다.<br><br>
      빠를 때 굵기와 속도 민감도는 한 쌍입니다. 민감도가 0이면 속도와 무관하게 선 굵기로 일정합니다.
    </div>
    <div class="btns">
      <button data-clear>Clear snow</button>
      <button data-copy>Copy values</button>
      <button data-reset>Reset</button>
    </div>`;
  document.body.appendChild(el);

  const q = (s) => el.querySelector(s);

  function apply() {
    for (const r of ROWS) {
      if (!r) continue;
      const [key, , , , , dp, uni] = r;
      q(`[data-k="${key}"]`).value = SNOW_TUNE[key];
      q(`[data-v="${key}"]`).textContent = SNOW_TUNE[key].toFixed(dp);
      // scale carries any correction main.js applies between the slider's
      // value and the uniform's, so the two never drift apart
      if (uni) uniforms[uni].value = SNOW_TUNE[key] * (scale[key] ?? 1);
    }
  }

  el.addEventListener('input', (e) => {
    const key = e.target.dataset.k;
    if (!key) return;
    SNOW_TUNE[key] = parseFloat(e.target.value);
    apply();
  });

  q('[data-clear]').addEventListener('click', () => onClear && onClear());

  q('[data-reset]').addEventListener('click', () => {
    Object.assign(SNOW_TUNE, DEFAULTS);
    apply();
  });

  q('[data-copy]').addEventListener('click', async () => {
    const n = (k, dp) => SNOW_TUNE[k].toFixed(dp);
    const out = `src/main.js
export const SNOW_TUNE = {
  cover:    ${n('cover', 2)},
  bank:     ${n('bank', 2)},
  bankEdge: ${n('bankEdge', 2)},
  midSnow:  ${n('midSnow', 2)},
  dust:     ${n('dust', 3)},
  erase:   ${n('erase', 2)},
  feather: ${n('feather', 2)},
  rim:     ${n('rim', 2)},
  ragged:  ${n('ragged', 2)},

  crack:    ${n('crack', 2)},
  sparkle:  ${n('sparkle', 3)},
  iceAlpha: ${n('iceAlpha', 2)},

  drawWide:  ${n('drawWide', 3)},
  drawFine:  ${n('drawFine', 3)},
  drawSpeed: ${n('drawSpeed', 4)},
  drawDepth: ${n('drawDepth', 2)},
};`;
    const btn = q('[data-copy]');
    try {
      await navigator.clipboard.writeText(out);
      btn.textContent = 'Copied';
    } catch {
      btn.textContent = 'See console';
    }
    console.log(out);
    setTimeout(() => { btn.textContent = 'Copy values'; }, 1400);
  });

  q('h4').addEventListener('click', () => {
    el.classList.toggle('min');
    q('[data-min]').textContent = el.classList.contains('min') ? '\u25B8' : '\u25BE';
  });

  apply();
}
