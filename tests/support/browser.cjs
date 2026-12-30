// Shared browser options and screenshot folder for every browser suite.
// macOS uses the real GPU. Elsewhere, or with TIMBERLINE_SOFTWARE=1, Chromium renders in software.
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const software=process.env.TIMBERLINE_SOFTWARE==='1'||process.platform!=='darwin';
const args=['--enable-unsafe-swiftshader',...software?[]:['--use-angle=metal','--ignore-gpu-blocklist','--enable-gpu']];
const folder=join(process.env.TIMBERLINE_SHOTS||tmpdir(),'timberline-tests');
mkdirSync(folder,{recursive:true});
module.exports={args,software,shot:name=>join(folder,name)};
