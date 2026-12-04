import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url),read=name=>readFile(new URL(name,root),'utf8');
let html=await read('web/index.html');
const styles=await read('web/styles.css');
html=html.replace('<body>',()=>'<body data-demo="true">');
html=html.replace('<link rel="stylesheet" href="styles.css">',()=>'<style>'+styles+'</style>');
for(const name of ['core.js','markdown.js','app.js']){
  const code=(await read('web/'+name)).replace(/<\/script/gi,'<\\/script');
  const tag='<script src="'+name+'"></script>';
  if(!html.includes(tag))throw new Error('missing script tag: '+name);
  // Function replacement: avoids `$&`/`$`` insertion semantics inside the source.
  html=html.replace(tag,()=>'<script>\n'+code+'\n</script>');
}
if(/<script src="/.test(html))throw new Error('unreplaced script tag remains');
await writeFile(new URL('admin-editor-demo.html',root),html);console.log('Built standalone demo; memory only, no server writes.');
