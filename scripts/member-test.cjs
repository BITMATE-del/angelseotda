const fs=require('fs'),pw=require("playwright");
const mock={stats:[{game:0,wins:9,games:15}],results:[],sessions:[],issues:[],matches:Array.from({length:10},(_,i)=>({game:i%3,at:Date.now()-5000*i,won:!i,label:"장땡",details:{}}))};
let src=fs.readFileSync("Lounge.tsx","utf8").split("function Economics")[0].replace(/^import .* from "\.\/.*$/gm,"").replace('import "./member.css";','');
src+='\nimport {createRoot} from "react-dom/client"; const root=createRoot(document.querySelector("main")); const Replay=()=>null,FundingPanel=()=>null,Security=()=>null,Referrals=()=>null,request=async()=>'+JSON.stringify(mock)+';function render(){root.render(<div className="aa-inner aa-lobby"><Member user={{id:"1",nickname:"한글닉네임테스트한글닉네임테스트",role:"owner",portrait:"♠"}} page="me" section={location.hash.split("/")[1]||""} balance={12000}/></div>)};window.onhashchange=render;render()';
src=src.replace('async()=>{"stats"', 'async()=>({"stats"').replace('};function render()', '});function render()');
const js=require("esbuild").buildSync({stdin:{contents:src,loader:"tsx",resolveDir:process.cwd()},jsx:"automatic",bundle:true,write:false}).outputFiles[0].text;
(async()=>{const browser=await pw.chromium.launch();const p=await browser.newPage();
p.on("pageerror",e=>{throw e});
await p.route("https://test.invalid/",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><html lang="ko"><style>*{box-sizing:border-box}body{margin:0}a{text-decoration:none}button{font:inherit}'+fs.readFileSync("arena.css") +fs.readFileSync("member.css")+'</style><main class="aa ar" data-game="home"></main></html>'}));
await p.goto("https://test.invalid/");await p.addScriptTag({content:js});
for(let width of [320,360,390,768,800,1280]){
await p.setViewportSize({width,height:850});
for(const tab of ["","profile","security","support","wallet","referrals"]){
const sel=".mp-menu a[href='#me"+(tab?"/"+tab:"")+"']";
await p.click(sel);await p.waitForSelector(sel+'[aria-current=page]');
const fail=await p.evaluate(()=>{let a=document.querySelector('.mp-access').getBoundingClientRect(),b=document.querySelector('.mp-id a:last-child').getBoundingClientRect();return [document.body.scrollWidth>innerWidth,a.left<b.right&&a.top<b.bottom&&b.top<a.bottom,document.querySelectorAll('.mp-menu a').length!==6]});
if(fail.some(Boolean))throw Error(width+" "+tab+" "+fail);
if(!tab){await p.getByText("도리짓고땡",{exact:true}).last().click();await p.waitForFunction(()=>document.querySelectorAll(".mp-match").length===3);await p.click(".mp-filter button:first-child");await p.click(".mp-more");await p.waitForFunction(()=>document.querySelectorAll(".mp-match").length===10);await p.click(".mp-more")}
}
console.log("PASS",width)}
await browser.close()})().catch(e=>{console.error(e);process.exit(1)})
