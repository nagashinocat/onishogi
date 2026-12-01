// 小窓の set() を何度もくり返しても GPU の物（形・画像）が増えないことの確認：node tools/check-oni-stage.mjs（8行とも textures が同じ数なら合格）
import { withBrowser } from './screenshot.mjs';
await withBrowser(async ({ url, browser }) => {
  const p = await browser.newPage();
  await p.setViewport({ width: 390, height: 600 });
  await p.goto(`${url}?view=oniStage&key=blue-healer&looks=pole-red-oni,top-flower&name=a&w=340&h=480`);
  await p.waitForFunction('window.__ready===true',{timeout:30000});
  const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
  const dbg=()=>p.evaluate(()=>JSON.stringify(__stage.debug()));
  const run=async(label,f)=>{ for(let k=0;k<2;k++){ for(let i=0;i<20;i++) await p.evaluate(f,i); await sleep(300); console.log(label,await dbg()); } };
  await run('name-only',(i)=>__stage.set({name:'x'+i}));
  await run('looks-same',(i)=>__stage.set({looks:{pole:'pole-red-oni',top:'top-flower'}}));
  await run('looks-hair',(i)=>__stage.set({looks:{hair:'hair-pink'}}));
  await run('potion',(i)=>__stage.set({potion:i%2?'poison':'bomb'}));
});
