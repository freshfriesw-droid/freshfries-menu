/* Fresh Fries: non-blocking logo loop + optional cinematic intro. */
(() => {
  'use strict';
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
    .ff-brand-intro button.ff-intro-sound{inset-inline-end:auto;inset-inline-start:16px}
    .ff-brand-intro{position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:#000;color:#fff;overflow:hidden;z-index:2147483000}
    .ff-brand-intro::backdrop{background:#000}
    .ff-brand-intro video{width:100%;height:100%;object-fit:contain;display:block}
    .ff-brand-intro button{position:absolute;top:max(16px,env(safe-area-inset-top));inset-inline-end:16px;z-index:2;background:#151515d9;border:1px solid #fff8;border-radius:24px;padding:10px 18px;color:#fff;font:600 15px system-ui;cursor:pointer}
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
  const logo=makeVideo('./brand/logo-loop.mp4',true);
  wrap.append(logo);
  const fallback=()=>wrap.classList.remove('ff-playing');
  logo.addEventListener('playing',()=>wrap.classList.add('ff-playing'));
  ['error','waiting','stalled','pause','emptied'].forEach(e=>logo.addEventListener(e,fallback));
  const playLogo=()=>{if(!document.hidden&&!reduce.matches) logo.play().catch(fallback);};
  let intro=null, introVideo=null, finished=false, introTimer=0, stallTimer=0;
  let attempted=false;
  try{attempted=sessionStorage.getItem('ff-intro-v1')==='1';}catch{}
  const finish=()=>{
    if(finished)return;finished=true;clearTimeout(introTimer);clearTimeout(stallTimer);
    if(introVideo){introVideo.pause();introVideo.removeAttribute('src');introVideo.load();}
    if(intro){if(intro.open)intro.close();intro.remove();}
    playLogo();
  };
  const startIntro=()=>{
    if(attempted||reduce.matches||document.hidden||typeof HTMLDialogElement==='undefined'){finish();return;}
    try{sessionStorage.setItem('ff-intro-v1','1');}catch{}
    intro=document.createElement('dialog');intro.className='ff-brand-intro';intro.setAttribute('aria-label','افتتاحية فريش فرايز');
    introVideo=makeVideo('./brand/logo-intro.mp4?v=2',false);
    introVideo.muted=false;introVideo.defaultMuted=false;introVideo.removeAttribute('muted');
    const skip=document.createElement('button');skip.type='button';skip.textContent='تخطي';skip.addEventListener('click',finish);
    const sound=document.createElement('button');sound.type='button';sound.className='ff-intro-sound';
    const soundLabel=()=>{sound.textContent=introVideo.muted?'تشغيل الصوت':'كتم الصوت';sound.setAttribute('aria-pressed',String(!introVideo.muted));};
    soundLabel();sound.addEventListener('click',()=>{introVideo.muted=!introVideo.muted;soundLabel();if(!introVideo.muted)introVideo.play().catch(()=>{introVideo.muted=true;soundLabel();});});
    intro.append(introVideo,skip,sound);document.body.append(intro);
    // Never cover the menu until the video is actually playing.
    introTimer=setTimeout(finish,1600);
    introVideo.addEventListener('playing',()=>{
      if(finished)return;clearTimeout(stallTimer);
      if(!intro.open){clearTimeout(introTimer);try{intro.showModal();skip.focus({preventScroll:true});}catch{finish();return;}introTimer=setTimeout(finish,11000);}
    });
    ['ended','error'].forEach(e=>introVideo.addEventListener(e,finish));
    introVideo.addEventListener('waiting',()=>{if(intro.open){clearTimeout(stallTimer);stallTimer=setTimeout(finish,1000);}});
    intro.addEventListener('cancel',e=>{e.preventDefault();finish();});
    introVideo.play().catch(()=>{if(finished)return;introVideo.muted=true;soundLabel();introVideo.play().catch(finish);});
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden){logo.pause();if(!finished)finish();}else if(finished)playLogo();});
  reduce.addEventListener?.('change',()=>{if(reduce.matches){logo.pause();fallback();finish();}else if(finished)playLogo();});
  // Start after the menu has already rendered; static logo remains usable.
  startIntro();
})();
