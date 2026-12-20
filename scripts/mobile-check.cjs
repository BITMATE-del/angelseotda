const fs=require("fs"),b=require(require.resolve("playwright/package.json").replace("package.json","lib/transform/babelBundle.js")),read=x=>fs.readFileSync(x,"utf8");
const jsx=(tag,p)=>{let {children:c,...attrs}=p;if(typeof tag==="function")return tag(p);return '<'+tag+' '+Object.entries(attrs).filter(([k,v])=>!k.startsWith("on")&&v!=null&&!(k=='disabled'&&!v)).map(([k,v])=>(k==="className"?'class':k)+'="'+v+'"').join(" ")+'>'+[c].flat(Infinity).filter(x=>x!=null&&typeof x!=="boolean").join("")+'</'+tag+'>'};
const code=b.babelTransform(read("Felt.tsx").split("const pts=")[1].split("const deck=")[0].replace(/^/,"const pts="),"f.tsx",false,[],[],"a").code;
let game,mode;const labels=['다이','체크','콜','삥','따당','하프','쿼터','올인'],names=Object.fromEntries(labels.map(x=>[x,x])),stages={final:'마지막 베팅',make:'짓기',pair:'승부패 선택',squeeze:'패 쪼기'};
const mod={};new Function("require","exports","scope","with(scope){"+code+"\n}")(()=>({jsx,jsxs:jsx}),mod,{useTableMotion:()=>null,names,stages,useState:()=>[['1','2','3']],DealerPortrait:()=>'<i class="ar-portrait"></i>',Face:()=>game===2?'<span class="aa-face">10<b>♥</b></span>':'<img class="aa-face" src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'63\' height=\'100\'%3E%3Crect width=\'63\' height=\'100\' fill=\'ivory\'/%3E%3C/svg%3E">',evaluateSutda2:()=>({name:"장땡"}),validateDoriMake:()=>({ok:true,hand:{label:"갑오"},makeTotal:20}),doriMonthOf:()=>10,doriBestMake:()=>({made:true,combos:Array(4).fill({selected:[1,2,3],hand:{label:'갑오'}})})});
function pageHTML(n,s){
 game=n===5?1:n===4?2:0;mode=s;const max=game===1?4:5,hand=Array.from({length:n},(_,i)=>String(i+1)),phase=['end','wait'].includes(s)?s:'play';
 const room={max,n,phase,step:2,log:Array(4).fill('가나다라마바사아자차카타파하 · 하프 250,000P'),flow:game===2?undefined:{stage:s,turnSeat:s==='final'?1:null,actions:labels.map(move=>({move,cost:1250000})),pot:12500000,bet:1250000},players:Array.from({length:max},(_,i)=>({me:i===0,pos:i+1,name:'가나다라마바사아자차카타파하',hand,won:i<2&&phase==='end',credit:1200000,portrait:'♠',last:'하프 250,000P',label:'삼팔광땡'}))};
 let decision=phase!=="play"?"":game!==2?mod.Decision({room}):'<div class="decision"><h3>저녁 · 교환할 패 선택</h3><div class="mycards">'+hand.map(()=>'<button aria-pressed="true"><span class="aa-face">10<b>♥</b></span></button>').join('')+'</div><div class="at-tools"><span>메이드</span><button>숫자순 정렬</button></div><button class="aa-go">4장 교환</button></div>';
 return '<main class="aa ar" data-game="'+game+'"><div class="aa-inner"><section class="aa-web"><div class="aa-box at-table seat-table"><div class="at-tools"><b>테스트 방 · '+n+'장</b><span>진행 중 · '+max+'/'+max+'명</span></div>'+mod.Felt({room,game,seconds:15})+decision+'<details><summary>참가자 메뉴</summary></details></div></section></div></main>';
}
(async()=>{const browser=await require('playwright').chromium.launch({channel:'chrome',args:['--no-sandbox']});const p=await browser.newPage({isMobile:true,hasTouch:true});await p.setContent('<!doctype html><html lang="ko"><meta name="viewport" content="width=device-width, initial-scale=1"><style>*{box-sizing:border-box;margin:0;padding:0;border:0 solid}body{line-height:1.5}button{font:inherit;color:inherit}img,svg{display:block}'+read('felt.css')+read("arena.css")+'</style><body></body></html>');
let total=0,fail=0,errors=new Set;
for(const [width,height] of [[320,568],[360,740],[390,844],[430,932],[568,320],[667,375],[844,390],[932,430],[768,1024],[1024,768]]){
await p.setViewportSize({width,height});
for(const n of [2,3,4,5])for(const s of ['wait','end',...(n===4?['draw']:['final',n===5?'make':n===3?'pair':'squeeze'])]){
await p.evaluate(h=>document.body.innerHTML=h,pageHTML(n,s));
const issues=await p.evaluate(()=>{const $=s=>[...document.querySelectorAll(s)],box=x=>x.getBoundingClientRect(),f=box($('.felt')[0]),out=[];
const all=$('.identity,.held,.bank,.table-brand,.pocket summary,.ticker,.mycards button,.decision button:not(.mycards button),.decision-title,.decision h3').filter(e=>box(e).width);
for(const [i,a] of all.entries()){const r=box(a),name=a.className||a.parentElement.className;
if(r.x<0||r.right>innerWidth+1||a.closest('.felt')&&(r.top<f.top-1||r.bottom>f.bottom+1))out.push(name+' clip');
if(a.matches('button')&&a.scrollWidth>a.clientWidth+1)out.push(name+' overflow');
for(const c of all.slice(i+1)){const t=box(c);if(Math.min(r.right,t.right)-Math.max(r.x,t.x)>1&&Math.min(r.bottom,t.bottom)-Math.max(r.y,t.y)>1)out.push(name+'/'+(c.className||c.parentElement.className))}
}
if(document.documentElement.scrollWidth>innerWidth)out.push('scroll');
return [...new Set(out)]});
total++;if(issues.length){fail++;for(const i of issues)if(!errors.has(i)){errors.add(i);console.log(width,n,s,i)}}
if([[320,5,'final'],[390,4,'end'],[667,5,'final'],[568,4,'draw'],[390,5,'make'],[844,4,'end']].some(a=>a.join()==[width,n,s].join()))await p.screenshot({path:width+'.png',fullPage:true})
}}
console.log({total,fail});if(fail)process.exitCode=1;await browser.close()})()
