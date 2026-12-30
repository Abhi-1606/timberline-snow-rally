// Vite serves the game during development and builds a copy in dist/ that opens straight from disk.
import {cpSync,readFileSync} from 'node:fs';
import {defineConfig} from 'vite';

// Plain scripts listed in index.html, copied as they are until the game uses modules.
const scripts=[...readFileSync('index.html','utf8').matchAll(/<script src="([^"]+)"><\/script>/g)].map(match=>match[1]);

export default defineConfig({
  base:'./',
  publicDir:false,
  build:{outDir:'dist',assetsDir:'build',emptyOutDir:true,modulePreload:false,target:'es2022'},
  server:{open:false},
  test:{include:['tests/unit/**/*.test.js'],environment:'node',passWithNoTests:true},
  plugins:[{
    name:'timberline-files',
    apply:'build',
    // Pages opened from disk cannot fetch "crossorigin" files, so the built page asks for them plainly.
    transformIndexHtml:{order:'post',handler:html=>html.replace(/ crossorigin(?=[ >])/g,'')},
    closeBundle(){
      for(const file of scripts)cpSync(file,'dist/'+file);
      cpSync('assets','dist/assets',{recursive:true});
    }
  }]
});
