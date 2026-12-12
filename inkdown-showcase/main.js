(() => {
'use strict';
const $ = (s, ctx=document)=>ctx.querySelector(s);
const $$ = (s, ctx=document)=>Array.from(ctx.querySelectorAll(s));
const root = document.documentElement;
const release = window.INKDOWN_RELEASE;
const paths = {
  windows:'<path stroke="none" fill="currentColor" d="M2 4.1 10.3 3v8H2zm9.6-1.3L22 1.3V11H11.6zM2 12.4h8.3v8L2 19.3zm9.6 0H22v9.8l-10.4-1.6z"/>',
  github:'<path stroke="none" fill="currentColor" d="M12 .8a11.5 11.5 0 0 0-3.63 22.4c.58.1.79-.25.79-.56V20.5c-3.21.69-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.09 1.76 1.19 1.76 1.19 1.02 1.76 2.68 1.25 3.34.96.11-.74.41-1.25.74-1.54-2.56-.29-5.25-1.29-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.3-.51-1.47.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.78 0c2.19-1.49 3.16-1.18 3.16-1.18.63 1.58.24 2.75.12 3.05a4.48 4.48 0 0 1 1.19 3.1c0 4.42-2.7 5.4-5.26 5.69.41.36.78 1.06.78 2.14v3.14c0 .31.21.66.79.55A11.5 11.5 0 0 0 12 .8Z"/>',
  upRight:'M6 18 18 6M6 6h12v12',download:'M12 3v12m-5-5 5 5 5-5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  up:'m5 11 7-7 7 7m-7-7v16',right:'m9 5 7 7-7 7',left:'m15 5-7 7 7 7',x:'m6 6 12 12M6 18 18 6',
  play:'<circle cx="12" cy="12" r="9.6"/><path d="m10 8.5 5 3.5-5 3.5Z" fill="currentColor" stroke-width="1.2"/>',
  flat:'<rect x="4" y="3" width="15" height="15" rx="3" transform="rotate(-5 12 12)"/><path d="M7 21h10a5 5 0 0 0 5-5V9"/>',
  news:'M3 6h3m0-3h15v15a3 3 0 0 1-3 3H5c-2 0-3-1-3-3V6h4v12a3 3 0 0 1-2 3M10 7h7m-7 4h7m-7 4h2m3 0h2',
  swiss:'<path d="M2.5 2.5h8v8h-8zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/><path stroke="none" fill="currentColor" d="M3 3h7v7H3zM14 14h7v7h-7z"/>',
  sun:'<circle cx="12" cy="12" r="4.3"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.5 1.5m12.6 12.6 1.5 1.5M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5"/>',
  moon:'M20.7 13a9 9 0 0 1-10-10A9.2 9.2 0 1 0 20.7 13Z',
  expand:'M3 9V4a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v5m0 6v5a1 1 0 0 1-1 1h-5m-6 0H4a1 1 0 0 1-1-1v-5',
  search:'<circle cx="10" cy="10" r="7.4"/><path d="m16 16 5 5"/>',
  zoomIn:'<circle cx="10" cy="10" r="7.4"/><path d="m16 16 5 5M7 10h6m-3-3v6"/>',
  zoomOut:'<circle cx="10" cy="10" r="7.4"/><path d="m16 16 5 5M7 10h6"/>',
  compare:'M12 2v20M8 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3M16 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3M6 8v8',
  move:'m7 7-5 5 5 5m10-10 5 5-5 5M3 12h18',
  pen:'m14 5 5 5M3 21l5-1 13-13a3.54 3.54 0 0 0-5-5L3 15l-1 6Z',
  split:'<rect x="2.4" y="3.3" width="19.2" height="17.4" rx="2.5"/><path d="M12 4v16"/>',
  code:'m7 6-5 6 5 6m10-12 5 6-5 6M14 4l-4 16',reset:'M3 5v6h6M4 10a8.5 8.5 0 1 1 1.5 7.6',
  document:'M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9ZM13 2v7h7M8 13h8m-8 4h6',
  heading:'M5 4v16M19 4v16M5 12h14',bold:'<path stroke-width="3" d="M6 4h7a4 4 0 1 1 0 8H6zm0 8h9a4 4 0 1 1 0 8H6z"/>',
  italic:'M10 4h10M4 20h10M15 4 9 20',quote:'M3 7h7v7l-4 4M3 7v7h7m4-7h7v7l-4 4m-3-11v7h7',
  check:'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11M8 10l4 4 9-10',
  list:'M8 5h13M8 12h13M8 19h13M3 5h.6M3 12h.6M3 19h.6',lock:'<rect x="4.5" y="10" width="15" height="11" rx="2.4"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  spark:'M10 3Q10 12 2 13q8 1 8 9 1-8 9-9-8-1-9-10Zm9-2v6m-3-3h6',
  fileCode:'M13 2H4v20h16V9L13 2v7h7M10 12l-2.5 3 2.5 3m4-6 2.5 3-2.5 3',
  fileType:'M13 2H4v20h16V9L13 2v7h7M8 18v-6l4 4 4-4v6',
  fileText:'M13 2H4v20h16V9L13 2v7h7M8 13h8m-8 4h6',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M9 9a3 3 0 1 1 5 2.3q-2 1-2 2.6M12 17h.01"/>',
  motion:'M2 12h4l3-9 5 18 3-9h5'
};
const icon = name=>'<svg class="ico" focusable="false" aria-hidden="true" viewBox="0 0 24 24">'+
  (paths[name].startsWith('<')?paths[name]:'<path d="'+paths[name]+'"/>')+'</svg>';
$$('[data-i]').forEach(el=>{el.outerHTML=icon(el.dataset.i)});
const motion=$('#motion'), media=matchMedia('(prefers-reduced-motion: reduce)');
let moving=!media.matches;
function setMotion(enabled){
  moving=enabled;
  root.classList.toggle('no-motion',!enabled);
  root.classList.toggle('motion-ok',enabled);
  motion.setAttribute('aria-pressed',String(enabled));
  $('span',motion).textContent=enabled?'动效开启':'动效关闭';
  const diagram=$('.chart-art svg');
  if(enabled) diagram.unpauseAnimations();
  else {
    diagram.pauseAnimations();
    $$('.hero,.art,.showcase,.end-page,.end-pen').forEach(el=>el.removeAttribute('style'));
  }
}
setMotion(moving);
motion.onclick=()=>setMotion(!moving);
media.addEventListener('change',event=>setMotion(!event.matches));
const reveal=new IntersectionObserver(entries=>{
  entries.forEach(({target,isIntersecting})=>{
    if(!isIntersecting)return;
    target.classList.add('seen');
    reveal.unobserve(target);
  });
},{rootMargin:'0px 0px 25px'});
$$('[data-reveal]').forEach(el=>reveal.observe(el));
root.classList.add('has-js');

const menuToggle=$('#menu-toggle');
function menu(show=false){
  menuToggle.setAttribute('aria-expanded',show);
  menuToggle.setAttribute('aria-label',show?'关闭导航':'打开导航');
  $('#menu').classList.toggle('open',show);
}
menuToggle.onclick=()=>menu(menuToggle.getAttribute('aria-expanded')!=='true');
document.addEventListener('click',event=>{ if(!menuToggle.contains(event.target))menu() });
document.addEventListener('keydown',event=>{
  if(event.key==='Escape' && $('#menu').classList.contains('open')) {menu();menuToggle.focus()}
});
const getDialog=id=>document.getElementById(id);
function popup(id){
  const open=$('dialog[open]');
  if(open)open.close();
  getDialog(id).showModal();
}
$$('[data-version]').forEach(v=>v.textContent='v'+release.version);
$$('[data-file]').forEach(el=>{el.href=release.windows[el.dataset.file]});
$$('[data-repo]').forEach(el=>{
  el.setAttribute('aria-label','GitHub 仓库');
  if(release.repository){
    el.href=release.repository; el.rel='noopener noreferrer'; el.target='_blank';
  } else {
    el.setAttribute('aria-haspopup','dialog');
    el.setAttribute('aria-label','GitHub 仓库（筹备中）');
    el.title='GitHub 仓库筹备中';
    el.addEventListener('click',event=>{ event.preventDefault(); popup('repository') });
  }
});
$$('[data-open]').forEach(el=>el.addEventListener('click',()=>popup(el.dataset.open)));
$$('[data-close]').forEach(el=>el.addEventListener('click',()=>el.closest('dialog').close()));
$$('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{
  if(event.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
}));

// The gallery uses captures of the same Markdown, at the same scroll position.
const skins=[
  {id:'flat',title:'扁平',note:'明快色块、圆角与硬阴影，给每天的记录添点趣味。'},
  {id:'news',title:'新闻',note:'暖纸色、衬线字与报头双线，慢下来读一篇长文。'},
  {id:'swiss',title:'瑞士',note:'醒目的红、干净的网格与粗线条，让结构一目了然。'}
];
const viewer=$('#viewer'), full=$('#large-screen'), screen=$('#screen'), bigScroll=$('.viewer-scroll');
$('#viewer-switch').append($('.families').cloneNode(true));
$('#viewer-light').append($('.lights').cloneNode(true));
$('#viewer-compare').append($('.compare').cloneNode(true));
$('.original').append($('.comparison').cloneNode(true));
const url=(style,light)=>'./assets/'+style+'-'+light+'.png';
const images=new Map();
function prepare(src){
  if(!images.has(src)){
    const img=new Image();
    img.src=src;
    images.set(src,img.decode().catch(()=>{}));
  }
  return images.get(src);
}
window.addEventListener('load',()=>{
  for(const family of skins) for(const light of ['light','dark'])prepare(url(family.id,light));
  // Prime system serif faces locally so the first newspaper reveal costs less.
  const warm=()=>{
    const context=document.createElement('canvas').getContext('2d');
    if(!context)return;
    for(const weight of [500,900]){
      context.font=weight+' 20px "Noto Serif SC", "Songti SC", STSong, SimSun, Georgia, serif';
      context.measureText('Inkdown 写作，自有风格 新闻');
    }
  };
  if(window.requestIdleCallback)requestIdleCallback(warm);
  else setTimeout(warm,1300);
});
let family=0,light='light', pending=0, transition;
let comparing=false,percent=50;
function sideBySide(){
  const next=skins[(family+1)%skins.length];
  for(const btn of $$('.compare'))btn.setAttribute('aria-pressed',comparing);
  for(const layer of $$('.comparison')){
    layer.hidden=!comparing;
    if(!comparing)continue;
    layer.style.setProperty('--position',percent+'%');
    const other=$('.other',layer);
    if(other.getAttribute('src')!==url(next.id,light))other.src=url(next.id,light);
    $('.before-tag',layer).textContent=skins[family].title;
    $('.after-tag',layer).textContent=next.title;
    const range=$('input',layer);
    range.value=percent;
    range.setAttribute('aria-valuetext',skins[family].title+' '+percent+'%，'+next.title+' '+(100-percent)+'%');
  }
  $('.showcase').inert=comparing;
  $('.case-wrap').classList.toggle('comparing',comparing);
  if(comparing) $('.showcase').style.transform='none';
}
for(const range of $$('.comparison input')){
  range.addEventListener('input',()=>{ percent=Number(range.value);sideBySide() });
  range.addEventListener('dblclick',()=>{percent=50;sideBySide()});
}
for(const btn of $$('.compare')){
  btn.addEventListener('click',()=>{
    if(viewer.classList.contains('zoomed'))zoom(false);
    comparing=!comparing;
    percent=50;
    sideBySide();
    if(comparing){
      const parent=viewer.open?viewer:$('.gallery');
      const layer=$('.comparison',parent);
      if(!viewer.open && layer.getBoundingClientRect().bottom>innerHeight)
        parent.scrollIntoView({block:'start',behavior:moving?'smooth':'instant'});
      if(moving) {
        const easing='cubic-bezier(.24,.96,.28,1)';
        $('.other',layer).animate([{clipPath:'inset(0 0 0 100%)'},{clipPath:'inset(0 0 0 50%)'}],{duration:580,easing});
        $('.split-line',layer).animate([{left:'100%'},{left:'50%'}],{duration:580,easing});
      }
    }else schedule();
  });
}
function renderSkin(){
  const selected=skins[family];
  root.dataset.family=selected.id;
  root.dataset.scheme=light;
  for(const el of $$('[data-style]'))el.setAttribute('aria-pressed',el.dataset.style===selected.id);
  for(const el of $$('.families'))el.style.setProperty('--step',family);
  for(const el of $$('[data-light]'))el.setAttribute('aria-pressed',el.dataset.light===light);
  $('#num').textContent='0'+(family+1);
  $('#family-title').textContent=selected.title;
  $('#description').textContent=selected.note;
  sideBySide();
  for(const img of [full,screen]){
    img.src=url(selected.id,light);
    img.alt='Inkdown '+selected.title+(light==='light'?'亮色':'暗色')+'主题中的《海风手记》，包含目录、灯塔插画与引文。';
  }
  $('meta[name=theme-color]').content=getComputedStyle(root).getPropertyValue('--paper').trim();
}
renderSkin();
async function changeSkin(index,scheme,event){
  index=(index+skins.length)%skins.length;
  if(index===family&&light===scheme)return;
  const cycle=++pending;
  family=index;
  light=scheme;
  transition?.skipTransition();
  await prepare(url(skins[index].id,scheme));
  if(cycle!==pending)return;
  if(!moving || !document.startViewTransition || viewer.open){
    renderSkin();
    if(moving) (viewer.open?full:screen).animate([{opacity:.4,filter:'blur(3px)'},{opacity:1,filter:'none'}],{duration:440,easing:'ease-out'});
    return;
  }
  const x=event?.clientX || innerWidth/2, y=event?.clientY || innerHeight/2;
  const radius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
  const at=' at '+x+'px '+y+'px)';
  transition=document.startViewTransition(renderSkin);
  transition.ready.then(()=>{
    if (cycle===pending) root.animate({clipPath:['circle(0px'+at,'circle('+Math.ceil(radius)+'px'+at]},
      {duration:695,easing:'cubic-bezier(.18,.76,.21,1)',pseudoElement:'::view-transition-new(root)'});
  }).catch(()=>{});
}
$$('[data-style]').forEach(b=>b.onclick=e=>changeSkin(skins.findIndex(s=>s.id===b.dataset.style),light,e));
$$('[data-light]').forEach(b=>b.onclick=e=>changeSkin(family,b.dataset.light,e));
$$('[data-step]').forEach(b=>b.onclick=e=>changeSkin(family+Number(b.dataset.step),light,e));
document.addEventListener('keydown',event=>{
  const inc=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
  if(event.target.matches('input,textarea,[contenteditable]'))return;
  if(!inc||(!viewer.open&&!event.target.closest('.gallery')))return;
  if(viewer.classList.contains('zoomed'))return;
  event.preventDefault();
  if(event.target.closest('.lights')){
    changeSkin(family,light==='light'?'dark':'light');
    const group=event.target.closest('.lights');
    group.querySelector('[data-light="'+light+'"]').focus();
  }else{
    changeSkin(family+inc,light);
    event.target.closest('.families')?.querySelectorAll('button')[family].focus();
  }
});
function zoom(to){
  if(to&&comparing){
    comparing=false;
    sideBySide();
  }
  viewer.classList.toggle('zoomed',to);
  $('#magnify').innerHTML=icon(to?'zoomOut':'zoomIn');
  $('#magnify').setAttribute('aria-label',to?'适应窗口':'查看原始尺寸');
  bigScroll.scrollTo({left:0,top:0,behavior:'instant'});
}
viewer.addEventListener('close',()=>zoom(false));
$('#magnify').onclick=full.onclick=()=>zoom(!viewer.classList.contains('zoomed'));
$$('[data-zoom]').forEach(el=>el.onclick=()=>popup('viewer'));
const stage=$('.showcase');
for(const node of [stage,full]){
  let start=null,swiped=false;
  node.addEventListener('touchstart',event=>{
    start=event.touches.length===1?event.touches[0]:null;
    swiped=false;
  },{passive:true});
  node.addEventListener('touchend',event=>{
    if(!start||viewer.classList.contains('zoomed'))return;
    const end=event.changedTouches[0];
    if(Math.abs(end.clientX-start.clientX)>50&&Math.abs(end.clientY-start.clientY)<40){
      changeSkin(family+(start.clientX>end.clientX?1:-1),light);
      swiped=true;
    }
  },{passive:true});
  node.addEventListener('click',e=>{
    if(swiped&&e.detail){ e.stopImmediatePropagation(); swiped=false; }
  },true);
}
// Interactions are based on native scrolling and never consume the wheel.
const hero=$('.hero'), header=$('#header'), progress=$('.progress'), tip=$('.zoom-tip');
const anchors=$$('nav a').map(link=>({link,target:$(link.hash)}));
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
let ticking=false;
function paintScroll(){
  ticking=false;
  const y=window.scrollY;
  header.classList.toggle('is-stuck',y>16);
  const visible=anchors.filter(({target})=>target.getBoundingClientRect().top<innerHeight*.37).at(-1);
  for(const item of anchors) item.link.classList.toggle('is-here',visible===item);
  progress.style.transform='scaleX('+clamp(y/(root.scrollHeight-innerHeight),0,1)+')';
  if(!moving)return;
  const {top,height}=hero.getBoundingClientRect();
  if(top+height>-300){
    const travel=clamp((header.offsetHeight-top)/height,0,1);
    hero.style.setProperty('--travel',travel.toFixed(3));
    $('.art').style.opacity=clamp((1-travel)*2.5,0,1);
  }
  const area=$('.case-wrap').getBoundingClientRect();
  if(!comparing&&area.bottom>0&&area.top<innerHeight) {
    const t=clamp((area.top-innerHeight*.3)/innerHeight,0,1)*Math.min(1,Math.max(0,y)/130);
    stage.style.transform=t>0&&innerWidth>760?'rotateX('+(-2*t)+'deg) scale('+(1-t*.023)+')':'none';
  }
  const close=$('.close-section').getBoundingClientRect();
  if(close.top<innerHeight){
    const t=clamp((innerHeight-close.top)/close.height,0,1);
    $('.end-page').style.translate=(-(1-t)*100)+'px '+((1-t)*80)+'px';
    $('.end-pen').style.translate=((1-t)*100)+'px '+((1-t)*110)+'px';
  }
}
function schedule(){
  if(!ticking){ ticking=true; requestAnimationFrame(paintScroll) }
}
window.addEventListener('scroll',schedule,{passive:true});
window.addEventListener('resize',schedule);
schedule();
let px=0,py=0,dx=0,dy=0,drifting=false;
function move(){
  px+=(dx-px)*.09; py+=(dy-py)*.09;
  if(moving){
    hero.style.setProperty('--floatX',px.toFixed(4));
    hero.style.setProperty('--floatY',py.toFixed(4));
  }
  drifting=moving&&Math.abs(dx-px)+Math.abs(dy-py)>.002;
  if(drifting)requestAnimationFrame(move);
}
function track(x,y){
  dx=x;dy=y;
  if(!drifting){drifting=true;requestAnimationFrame(move)}
}
window.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'||!moving||scrollY>innerHeight)return;
  track(2*e.clientX/innerWidth-1,2*e.clientY/innerHeight-1);
},{passive:true});
root.addEventListener('pointerleave',()=>track(0,0));
stage.addEventListener('pointermove',e=>{
  if(!moving||e.pointerType!=='mouse')return;
  const r=stage.getBoundingClientRect();
  tip.style.opacity='1';
  tip.style.transform='translate3d('+clamp(e.clientX-r.left+14,0,r.width-125)+'px,'+clamp(e.clientY-r.top+14,0,r.height-50)+'px,0)';
});
stage.addEventListener('pointerleave',()=>tip.style.opacity='0');
stage.addEventListener('click',()=>tip.style.opacity='0');
$$('.action').forEach(b=>b.addEventListener('pointerenter',e=>{
  const r=b.getBoundingClientRect();
  b.style.setProperty('--hover-x',e.clientX-r.left+'px');
  b.style.setProperty('--hover-y',e.clientY-r.top+'px');
}));

// Keep real <details> semantics, with a reversible height animation.
$$('details').forEach(item=>{
  const summary=$('summary',item);
  let animation,expanded=false;
  summary.addEventListener('click',event=>{
    if(!moving){expanded=!item.open;requestAnimationFrame(schedule);return}
    event.preventDefault();
    const start=item.getBoundingClientRect().height;
    animation?.cancel();
    expanded=!expanded;
    item.open=true;
    const end=expanded?item.getBoundingClientRect().height:summary.offsetHeight+1;
    item.style.overflow='hidden';
    animation=item.animate([{height:start+'px'},{height:end+'px'}],{duration:410,easing:'cubic-bezier(.19,1,.22,1)'});
    animation.onfinish=()=>{
      item.open=expanded;
      item.style.removeProperty('overflow');
      animation=null;
      schedule();
    };
  });
});
})();
