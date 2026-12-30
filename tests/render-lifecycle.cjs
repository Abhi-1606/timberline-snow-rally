const {args:browserArgs}=require('./support/browser.cjs');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({args:browserArgs});
 try{
  const page=await browser.newPage({viewport:{width:960,height:620},reducedMotion:'reduce'});
  await page.addInitScript(()=>{
    let id=0;
    window.bufferIds=new Set();
    const original=WebGLRenderingContext.prototype.createBuffer;
    const destroy=WebGLRenderingContext.prototype.deleteBuffer;
    WebGLRenderingContext.prototype.createBuffer=function(){
      const buffer=original.call(this);
      if(buffer){buffer.testId=++id;window.bufferIds.add(id);}
      return buffer;
    };
    WebGLRenderingContext.prototype.deleteBuffer=function(buffer){
      if(buffer)window.bufferIds.delete(buffer.testId);
      return destroy.call(this,buffer);
    };
  });
  await page.goto('file://'+process.cwd()+'/index.html');
  const click=id=>page.locator('[data-go="'+id+'"]').click();
  const buffers=()=>page.evaluate(()=>bufferIds.size);
  await click('setup');await page.waitForTimeout(220);const baseline=await buffers();
  for(let i=0;i<3;i++)for(let track=1;track<=5;track++)await click('track-'+(track%5));
  await page.waitForTimeout(300);
  const after=await buffers();
  assert.equal(after,baseline);
  console.log({baseline,after});
 }finally{await browser.close();}
})();
