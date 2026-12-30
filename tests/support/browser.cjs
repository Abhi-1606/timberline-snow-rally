// Shared browser options and screenshot folder for every browser suite.
// macOS uses the real GPU. Elsewhere, or with TIMBERLINE_SOFTWARE=1, Chromium renders in software.
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const software=process.env.TIMBERLINE_SOFTWARE==='1'||process.platform!=='darwin';
const args=['--enable-unsafe-swiftshader',...software?[]:['--use-angle=metal','--ignore-gpu-blocklist','--enable-gpu']];
const folder=join(process.env.TIMBERLINE_SHOTS||tmpdir(),'timberline-tests');
mkdirSync(folder,{recursive:true});

// Pages opened here wait for the game itself, never for a fixed time. Opening or reloading returns once the menu
// has been drawn, and clicks wait as long as a slow computer needs.
const patience=software?120000:45000;
function ready(page){
  page.setDefaultTimeout(patience);page.setDefaultNavigationTimeout(patience);
  // The title screen opens a session once. Suites start at the menu unless the address asks for the title.
  page.addInitScript(()=>{try{if(!/[?&]title\b/.test(location.search))sessionStorage.setItem('timberline.title','seen');}catch{}});
  const drawn=()=>page.waitForFunction(()=>document.documentElement.dataset.ready==='yes'||!document.querySelector('#game'));
  for(const name of ['goto','reload']){
    const own=page[name].bind(page);
    page[name]=async(...input)=>{const reply=await own(...input);await drawn();return reply;};
  }
  // Waits for whole drawn frames, whatever their speed.
  page.drawn=(frames=12)=>page.evaluate(n=>new Promise(done=>{(function next(){n--?requestAnimationFrame(next):done();})();}),frames);
  return page;
}
async function launch(options={args},type=require('playwright').chromium){
  const browser=await type.launch(options),open=browser.newPage.bind(browser),context=browser.newContext.bind(browser);
  browser.newPage=async(...input)=>ready(await open(...input));
  browser.newContext=async(...input)=>{
    const made=await context(...input),page=made.newPage.bind(made);
    made.newPage=async()=>ready(await page());
    return made;
  };
  return browser;
}
module.exports={args,software,launch,shot:name=>join(folder,name)};
