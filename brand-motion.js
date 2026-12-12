/* Fresh Fries: non-blocking animated logo only. */
(() => {
  'use strict';
  if (typeof FF360_ITEMS_MODE !== 'undefined' && FF360_ITEMS_MODE) return;
  const still=document.querySelector('header img[alt="شعار فريش فرايز"]');
  if(!still || document.getElementById('ffBrandMotion')) return;
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
  const conn=navigator.connection;
  if(reduce.matches || conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType||'')) return;
  const style=document.createElement('style');
  style.id='ffBrandMotion';
  style.textContent=`
    .ff-motion-logo{position:relative;display:flex;align-items:center;justify-content:center;width:128px;aspect-ratio:16/9;overflow:hidden;border-radius:12px;background:#000}
    .ff-motion-logo>img{max-width:100%;max-height:100%;object-fit:contain}
    .ff-motion-logo>video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;visibility:hidden}
    .ff-motion-logo.ff-playing>video{visibility:visible}
    .ff-motion-logo.ff-playing>img{visibility:hidden}
    @media(min-width:640px){.ff-motion-logo{width:160px}}
    .ff-motion-logo>img{height:100%;width:100%;padding:3px}
    @media(prefers-reduced-motion:reduce){.ff-motion-logo>video{visibility:hidden!important}.ff-motion-logo>img{visibility:visible!important}}
  `;
  document.head.append(style);
  const wrap=document.createElement('div'); wrap.className='ff-motion-logo';
  still.before(wrap); wrap.append(still);
  wrap.parentElement.style.padding='0';wrap.parentElement.style.background='#000';
  const makeVideo=(src,loop)=>{
    const v=document.createElement('video');
    v.muted=true;v.defaultMuted=true;v.playsInline=true;v.loop=loop;v.preload='none';
    v.setAttribute('muted','');v.setAttribute('playsinline','');
    v.setAttribute('aria-hidden','true');v.disablePictureInPicture=true;v.src=src;return v;
  };
  const logo=makeVideo('./assets/brand-static/e3c33cfc65d1ef8d49a4b41be415cf4881099287.mp4',true);
  wrap.append(logo);
  const fallback=()=>wrap.classList.remove('ff-playing');
  logo.addEventListener('playing',()=>wrap.classList.add('ff-playing'));
  ['error','waiting','stalled','pause','emptied'].forEach(e=>logo.addEventListener(e,fallback));
  const playLogo=()=>{if(!document.hidden&&!reduce.matches) logo.play().catch(fallback);};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)logo.pause();else playLogo();});
  reduce.addEventListener?.('change',()=>{if(reduce.matches){logo.pause();fallback();}else playLogo();});
  playLogo();
})();
