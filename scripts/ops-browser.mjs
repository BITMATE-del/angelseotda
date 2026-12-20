// Browser isolation: no live requests, login or application database.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 for(const width of [360,768,1366]){
  const page=await browser.newPage({viewport:{width,height:840}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  let account={id:"member",web_login:"tester",web_wallet_address:"T"+"A".repeat(33),web_telegram_username:"qa_member",nickname:"테스트회원",points:50000,reserved:13000,revision:0,status:"ACTIVE",sessions:1,cases:0,frozen:false};
  let requests=0;
  await page.route("**/*",async route=>{
   const url=new URL(route.request().url());
   if(url.origin!=="https://ops.test")return route.abort();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:'<meta charset="UTF-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/ops.css"><div id="app"></div><script type="module" src="/ops.js"></script>'});
   if(url.pathname==="/ops.js"||url.pathname==="/ops.css")return route.fulfill({contentType:url.pathname.endsWith(".js")?"application/javascript":"text/css",body:readFileSync(".qa-ui"+url.pathname)});
   if(url.pathname!=="/api/public/arena")return route.abort();
   const b=route.request().postDataJSON();
   if(b.action==="overview"&&new URL(page.url()).searchParams.has("login"))return route.fulfill({status:401,json:{}});
   if(b.action==="opsChange"){
    requests++;account={...account,revision:account.revision+1,frozen:b.kind==="freeze",points:account.points+(b.kind==="credit"?b.amount:0)};
   }
   const data={report:{date:"QA",summary:{},balances:[],alerts:[],pairs:[],broken:0,games:[],ads:[]},overview:{tables:[],summary:{total:1,web:1}},staff:{role:"owner",counts:{online:1,active:0,joined:1},options:{},tickets:[],summary:{balance:account.points,open:0},errors:0},
   opsMembers:{rows:[account]},opsWallet:{account,rows:[]},opsChange:{ok:true}};
   return route.fulfill({json:data[b.action]??{}});
  });
  page.setDefaultTimeout(5000);
  const click=label=>page.getByRole('button',{name:label,exact:true}).click();
  const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+width);
  await page.goto("https://ops.test/");
  await page.getByText("전체 회원 보유잔액").waitFor();await fits();
  await click("회원 포인트 관리");
  await page.getByText("테스트회원").click();
  await page.getByText("가입 정보 · 지갑주소와 텔레그램").click();
  await page.getByText("@qa_member",{exact:true}).waitFor();await page.getByText("T"+"A".repeat(33)).waitFor();await fits();
  console.log("PASS private profile",width);
  await click("차감");await page.getByPlaceholder("정수로 입력").fill('37001');
  await page.locator("textarea").fill("테스트");
  if(width===360){
   await page.setViewportSize({width,height:380});
   await page.locator("textarea").focus();
   await page.locator("textarea").scrollIntoViewIfNeeded();
   await fits();await page.getByRole("button",{name:"내용 확인"}).scrollIntoViewIfNeeded();
   assert(await page.getByRole("button",{name:"내용 확인"}).evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight+1));
   await page.setViewportSize({width,height:840});
   console.log("PASS keyboard viewport");
  }
  assert(await page.getByRole("button",{name:"내용 확인"}).isDisabled());await fits();
  await click("지급");await page.getByPlaceholder("정수로 입력").fill("500");
  await page.locator("textarea").fill("테스트");await click("내용 확인");await click("지급 확정");
  await page.getByText("50,500P",{exact:true}).first().waitFor();
  await click("포인트 동결");await page.locator("textarea").fill("테스트");await click("내용 확인");await click("포인트 동결 확정");
  await page.getByRole("button",{name:"동결 해제",exact:true}).waitFor();
  assert(await page.getByRole("button",{name:"차감",exact:true}).isDisabled());
  await fits();assert.deepEqual(errors,[]);assert.equal(requests,2);
  console.log("PASS admin browser",width,"overview, member, debit guard, credit, freeze, no overflow");
  await page.locator("select[aria-label='운영 메뉴']").evaluate(el=>{el.value="일일 보고서";el.dispatchEvent(new Event("change",{bubbles:true}))});
  await page.getByText("현재 원장 대조").waitFor();await fits();
  await page.setViewportSize({width:844,height:390});await fits();
  await page.goto("https://ops.test/?qa#replay");
  await click("처음부터 재생");await click("일시정지");
  await click("결과 보기");await page.getByText("본인",{exact:false}).waitFor();
  await click("소리·화면");await click("애니메이션 켜짐");
  assert(await page.evaluate(()=>document.documentElement.classList.contains("arena-lite")));
  await fits();assert.deepEqual(errors,[]);
  console.log("PASS replay and animation preferences",width);
  await page.goto("https://ops.test/?login");
  await page.getByText("관리자 로그인",{exact:true}).waitFor();
  assert.equal(await page.locator("form.operator-login input").count(),2);
  assert.equal(await page.locator("input[name=otp]").count(),0);
  await page.close();
 }
}finally{await browser.close()}


