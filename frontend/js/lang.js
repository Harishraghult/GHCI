/* Languages. Hindi and Tamil live in i18n.js and beside the code. Each language also has a file in js/lang/, fetched only when
   someone picks it, holding: s = {English: translation}, p = [[English with {0}, translation with {0}]], n = names in that script. */
const LANGS=[['en','English'],['hi','हिन्दी'],['ta','தமிழ்'],['te','తెలుగు'],['kn','ಕನ್ನಡ'],['mr','मराठी'],['gu','ગુજરાતી']];
const LANG_V=18,LX={},LXQ={},LMISS={};
const addLang=(l,d)=>{const lit=s=>s.replace(/\{\d\}/g,'').length;
 LX[l]={s:d.s,n:d.n||{},memo:new Map(),p:(d.p||[]).sort((a,b)=>lit(b[0])-lit(a[0])).map(([en,to])=>{const ix=[];
  return[new RegExp('^'+en.split(/(\{\d\})/).map(x=>/^\{\d\}$/.test(x)?(ix.push(+x[1]),'([\\s\\S]*?)'):x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('')+'$'),to,ix,lit(en)]})}};
const LFONT={te:'Telugu',kn:'Kannada',gu:'Gujarati'};
function loadLang(l){if(LFONT[l]&&!document.getElementById('lf-'+l)){const f=document.createElement('link');f.rel='stylesheet';f.id='lf-'+l;f.href=`https://fonts.googleapis.com/css2?family=Noto+Sans+${LFONT[l]}:wght@400;600;800&display=swap`;document.head.append(f)}
 if(l==='en'||LX[l])return Promise.resolve();
 return LXQ[l]=LXQ[l]||new Promise((ok,no)=>{const s=document.createElement('script');s.src=`js/lang/${l}.js?v=${LANG_V}`;s.onload=ok;s.onerror=()=>{delete LXQ[l];s.remove();no(new Error(l))};document.head.append(s)})}
/* English text -> chosen language. Values caught by a pattern are translated too, when they are known text. */
function xl(en){const d=LX[S.lang];if(!d||!en||typeof en!=='string')return en;const v=d.s[en];if(v)return v;if(d.memo.has(en))return d.memo.get(en);
 let out=en;for(const[re,to,ix,n]of d.p){const m=re.exec(en);if(!m||n<14&&m.slice(1).some(v=>v.length>30))continue; /* short patterns such as "{0} of {1}" must not catch whole sentences */
  const val={};ix.forEach((k,i)=>{const v=m[i+1];val[k]=d.s[v]||v&&d.s[v[0].toUpperCase()+v.slice(1)]||v});out=to.replace(/\{(\d)\}/g,(_,k)=>val[k]??'');break}
 if(out===en)(LMISS[S.lang]||(LMISS[S.lang]=new Set())).add(en);
 if(d.memo.size>4000)d.memo.clear();d.memo.set(en,out);return out}
/* Names of sample people and of Saathi itself are written in the reader's script. Only what is shown changes, never stored data. */
let nameRe=null,nameL='';
function nameFix(root){const d=LX[S.lang];if(!d||!d.n)return;if(nameL!==S.lang){nameL=S.lang;const k=Object.keys(d.n).sort((a,b)=>b.length-a.length);nameRe=k.length?new RegExp('(?<![\\p{L}@./])(?:'+k.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}@/]|\\.[a-z])','gu'):null}
 if(!nameRe)return;const fix=x=>x.replace(nameRe,m=>d.n[m]||m);
 const one=n=>{if(n.parentElement&&n.parentElement.closest('script,style,textarea,select[data-langsel]'))return;const v=n.nodeValue;if(/[A-Za-z]/.test(v)){const w=fix(v);if(w!==v)n.nodeValue=w}};
 if(root.nodeType===3){one(root);return}if(root.nodeType!==1&&root.nodeType!==9)return;const w=document.createTreeWalker(root,4);while(w.nextNode())one(w.currentNode);
 (root.querySelectorAll?root.querySelectorAll('[aria-label]'):[]).forEach(e=>{const v=e.getAttribute('aria-label'),x=fix(v);if(x!==v)e.setAttribute('aria-label',x)})}
const nm=x=>{const d=LX[S.lang];return d&&d.n&&d.n[x]||x},ini=x=>[...String(nm(x)||'?').trim()][0]||'?';
/* Sample text already filled into a form is shown translated. The stored original goes back in when the form is sent unchanged,
   so changing the language again still works. */
const known=v=>{if(S.lang==='en'||!/[A-Za-z]{2}/.test(v))return v;const D=S.lang==='hi'?HI:S.lang==='ta'?TA:(LX[S.lang]||{}).s||{};return D[v]||nm(v)};
function fieldFix(root){if(!root.querySelectorAll)return;const q='textarea,input:not([type]),input[type=text]';[...(root.matches&&root.matches(q)?[root]:[]),...root.querySelectorAll(q)].forEach(e=>{if(e._o!==undefined||!e.value)return;const v=known(e.value);if(v!==e.value){e._o=e.value;e._t=e.value=v}})}
addEventListener('submit',e=>{const f=[...e.target.elements].filter(x=>x._o!==undefined&&x.value===x._t);f.forEach(x=>x.value=x._o);setTimeout(()=>f.forEach(x=>{if(x.isConnected&&x.value===x._o)x.value=x._t}))},true);
function watchNames(){nameFix(document.body);fieldFix(document.body);new MutationObserver(ms=>{for(const m of ms){if(m.type==='characterData')nameFix(m.target);else m.addedNodes.forEach(n=>{nameFix(n);fieldFix(n)})}}).observe(document.body,{childList:true,subtree:true,characterData:true})}
