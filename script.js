/* =========================================================
   Liquid Glass — interactions
   ========================================================= */

// ナビゲーションのアクティブリンク切替
const navLinks = document.querySelectorAll('.nav-menu a');
navLinks.forEach(link => {
  link.addEventListener('click', e => {
    navLinks.forEach(l => l.classList.remove('active'));
    link.classList.add('active');
    const href = link.getAttribute('href');
    if (href && href.startsWith('#')) {
      e.preventDefault();
      const target = document.querySelector(href);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
});

// スクロール位置に応じて最も近いセクションをアクティブに
const sections = document.querySelectorAll('section[id]');
window.addEventListener('scroll', () => {
  let current = '';
  const scrollPos = window.scrollY + 200;
  sections.forEach(section => {
    if (section.offsetTop <= scrollPos) current = section.id;
  });
  navLinks.forEach(link => {
    link.classList.toggle('active', link.getAttribute('href') === '#' + current);
  });
}, { passive: true });

// カードへのマウス追従ハイライト（CSS 変数経由で疑似要素に渡す）
document.querySelectorAll('.glass-card').forEach(card => {
  card.addEventListener('mousemove', e => {
    const rect = card.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    card.style.setProperty('--lg-mx', x + '%');
    card.style.setProperty('--lg-my', y + '%');
    card.style.setProperty('--lg-mouse-opacity', '1');
  });
  card.addEventListener('mouseleave', () => {
    card.style.setProperty('--lg-mouse-opacity', '0');
  });
});

// プレイヤー: 再生/一時停止トグル
const playBtn = document.querySelector('.ctrl-play');
const progressFill = document.querySelector('.progress-fill');
const progressThumb = document.querySelector('.progress-thumb');
const timeCurrent = document.querySelector('.progress-time span:first-child');

let isPlaying = false;
let progress = 38;
let interval = null;

const playIcon  = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7L8 5z"/></svg>';
const pauseIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z"/></svg>';

function formatTime(percent) {
  const total = 228; // 3:48
  const sec = Math.floor((percent / 100) * total);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

if (playBtn) {
  playBtn.addEventListener('click', () => {
    isPlaying = !isPlaying;
    playBtn.innerHTML = isPlaying ? pauseIcon : playIcon;
    if (isPlaying) {
      interval = setInterval(() => {
        progress += 0.3;
        if (progress >= 100) {
          progress = 0;
          isPlaying = false;
          playBtn.innerHTML = playIcon;
          clearInterval(interval);
        }
        progressFill.style.width = progress + '%';
        progressThumb.style.left = progress + '%';
        if (timeCurrent) timeCurrent.textContent = formatTime(progress);
      }, 200);
    } else {
      clearInterval(interval);
    }
  });
}

// プログレスバー クリックでシーク
const progressBar = document.querySelector('.progress-bar');
if (progressBar) {
  progressBar.addEventListener('click', e => {
    const rect = progressBar.getBoundingClientRect();
    progress = ((e.clientX - rect.left) / rect.width) * 100;
    progressFill.style.width = progress + '%';
    progressThumb.style.left = progress + '%';
    if (timeCurrent) timeCurrent.textContent = formatTime(progress);
  });
}

// メール購読フォーム
function subscribe() {
  const input = document.getElementById('email-input');
  const msg = document.getElementById('contact-msg');
  const email = input.value.trim();
  if (!email) return;
  msg.textContent = `✓ ${email} を登録しました。`;
  input.value = '';
  setTimeout(() => { msg.textContent = ''; }, 4000);
}
window.subscribe = subscribe;

// 背景画像のフォールバック付きロード
// Unsplash の日本人女性ポートレート候補を順に試す
const bgImage = document.getElementById('bg-image');
const bgCandidates = [
  'https://images.unsplash.com/photo-1614283233556-f35b0c801ef1?auto=format&fit=crop&w=2400&q=85',
  'https://images.unsplash.com/photo-1601412436009-d964bd02edbc?auto=format&fit=crop&w=2400&q=85',
  'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=2400&q=85',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=2400&q=85',
  'https://source.unsplash.com/2400x1600/?japanese,woman,portrait'
];

let bgIndex = 0;
function tryLoadBackground() {
  if (bgIndex >= bgCandidates.length) {
    console.warn('All background candidates failed; using gradient fallback.');
    return;
  }
  bgImage.src = bgCandidates[bgIndex];
}
bgImage.addEventListener('load', () => {
  bgImage.classList.add('loaded');
});
bgImage.addEventListener('error', () => {
  bgIndex++;
  tryLoadBackground();
});
tryLoadBackground();

// パララックス背景（マウスでわずかに動く）
document.addEventListener('mousemove', e => {
  const x = (e.clientX / window.innerWidth - 0.5) * 12;
  const y = (e.clientY / window.innerHeight - 0.5) * 12;
  if (bgImage) bgImage.style.transform = `scale(1.05) translate(${x}px, ${y}px)`;
});

/* =========================================================
   リキッドグラス カスタムカーソル
   ========================================================= */
const cursor = document.getElementById('cursor-glass');
if (cursor && window.matchMedia('(hover: hover)').matches) {
  let targetX = 0, targetY = 0;
  let actualX = 0, actualY = 0;
  let firstMove = true;

  document.addEventListener('mousemove', e => {
    targetX = e.clientX;
    targetY = e.clientY;
    if (firstMove) {
      actualX = targetX;
      actualY = targetY;
      firstMove = false;
    }
    cursor.classList.add('visible');
  });

  document.addEventListener('mouseleave', () => {
    cursor.classList.remove('visible');
  });

  document.addEventListener('mouseenter', () => {
    cursor.classList.add('visible');
  });

  /* クリック演出 */
  document.addEventListener('mousedown', () => cursor.classList.add('pressed'));
  document.addEventListener('mouseup',   () => cursor.classList.remove('pressed'));

  /* インタラクティブ要素のホバー検出 */
  const interactiveSelector =
    'a, button, input, textarea, select, [role="button"], [onclick], ' +
    '.glass-button, .glass-button-pill, .ctrl-btn, .nav-menu a, ' +
    '.progress-bar';

  document.addEventListener('mouseover', e => {
    if (e.target.closest(interactiveSelector)) {
      cursor.classList.add('hover-interactive');
    }
  });
  document.addEventListener('mouseout', e => {
    if (e.target.closest(interactiveSelector) &&
        !e.relatedTarget?.closest(interactiveSelector)) {
      cursor.classList.remove('hover-interactive');
    }
  });

  /* スムーズな追従アニメーション */
  function animateCursor() {
    actualX += (targetX - actualX) * 0.22;
    actualY += (targetY - actualY) * 0.22;
    cursor.style.transform =
      `translate3d(${actualX - 28}px, ${actualY - 28}px, 0)`;
    requestAnimationFrame(animateCursor);
  }
  animateCursor();
}
