const {_electron:electron}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
(async()=>{
  fs.mkdirSync('.qa/alignment',{recursive:true});
  const app=await electron.launch({args:[path.join(__dirname,'ui-fixture.cjs')]});
  const results=[];
  try {
    const page=await app.firstWindow();
    page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await app.evaluate(()=>globalThis.qaSeed({selectedAccountId:'demo',accounts:[{id:'demo',uuid:'demo',name:'WardenNetwork'}]}, {connection:'online',accountId:'demo',me:{id:'demo',username:'WardenNetwork'},friends:[],incoming:[],outgoing:[],blocked:[]}));
    await page.reload();
    await page.waitForFunction(()=>document.getElementById('topAccountName').textContent==='WardenNetwork');
    await page.emulateMedia({reducedMotion:'reduce'});
    const measure=async selector=>page.locator(selector).evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,cx:r.x+r.width/2,cy:r.y+r.height/2};}));
    const equal=(a,b,message,tolerance=1)=>assert(Math.abs(a-b)<=tolerance,`${message}: ${a} vs ${b}`);
    const screenshot=async name=>page.screenshot({path:'.qa/alignment/'+name+'.png',animations:'disabled'});
    for(const [width,height,zoom] of [[1240,760,1],[820,560,1],[1240,760,.8],[1600,900,1.25]]) {
      const tag=`${width}x${height}-${zoom}`;
      console.log('Checking alignment '+tag);
      await app.evaluate(({BrowserWindow},spec)=>{const window=BrowserWindow.getAllWindows()[0];window.setSize(spec.width,spec.height);window.webContents.setZoomFactor(spec.zoom);},{width,height,zoom});
      await page.locator('[data-view="home"]').click();
      await page.waitForTimeout(100);
      const [stage]=await measure('.home-stage'),[player]=await measure('.skin-display');
      equal(stage.cx,player.cx,'Player centered on home canvas');
      const [play]=await measure('#playBtn'),[version]=await measure('#versionBtn');
      equal(play.height,version.height,'Play/version control heights');
      equal(play.cy,version.cy,'Play/version vertical centers');
      assert.equal(await page.locator('.brand-mark').count(),0,'No added S badge');
      assert.equal(await page.locator('.home-intro,.home-edition,.launch-heading').count(),0,'No added home text');
      if(await page.locator('#friendsPanelToggle').getAttribute('aria-expanded')!=='true')await page.locator('#friendsPanelToggle').click();
      const headerParts=await measure('#socialLiveDot, #socialConnectionLabel, #socialStatusBtn .social-status-chevron, #socialRailCloseBtn > svg');
      headerParts.forEach(part=>equal(part.cy,headerParts[1].cy,'Presence dot, label, arrow and close icon share a center line',.5));
      await page.locator('#socialStatusBtn').click();
      const [openArrow]=await measure('#socialStatusBtn .social-status-chevron');
      equal(openArrow.cy,headerParts[1].cy,'Open dropdown arrow stays centered',.5);
      await page.locator('#socialStatusBtn').click();
      await page.locator('[data-social-tab="friends"]').click();
      const tabs=await measure('.social-tab');
      tabs.forEach(tab=>{equal(tab.height,tabs[0].height,'Satellite tab heights');equal(tab.cy,tabs[0].cy,'Satellite tab alignment');});
      for(const [tabSelector,countSelector] of [['friends','#socialFriendCount'],['requests','#socialRequestCount']]) {
        const [tab]=await measure(`[data-social-tab="${tabSelector}"]`),[count]=await measure(countSelector);
        equal(tab.cy,count.cy,`${tabSelector} count on same line`);
        assert(count.right<=tab.right && count.x>=tab.x,`${tabSelector} count stays inside its tab`);
        const label=await page.locator(`[data-social-tab="${tabSelector}"]`).evaluate(el=>{const r=document.createRange();r.selectNodeContents(el.childNodes[0]);const b=r.getBoundingClientRect();return {right:b.right,cy:b.y+b.height/2};});
        assert(count.x-label.right>=4,'Badge separated from tab label');
        equal(label.cy,count.cy,'Badge vertically aligned with text',2);
      }
      if(zoom===1)await screenshot('friends-'+tag);
      await page.locator('[data-social-tab="add"]').click();
      const [input]=await measure('#socialSearchInput'),[search]=await measure('#socialSearchForm .social-send-small');
      equal(input.height,search.height,'Friend search control heights');
      equal(input.cy,search.cy,'Friend search controls vertically centered');
      assert(input.y>=tabs[0].bottom+10,'Search form starts below tabs');
      assert(search.x-input.right>=7,'Search field/button spacing');
      if(zoom===1)await screenshot('add-'+tag);
      if(await page.locator('#friendsPanelToggle').getAttribute('aria-expanded')==='true')await page.locator('#friendsPanelToggle').click();
      await page.locator('[data-view="mods"]').click();
      await page.waitForSelector('.mod-card .mod-icon');
      const cards=await page.locator('.mod-card').evaluateAll(elements=>elements.map(card=>{
        const icon=card.querySelector('.mod-icon').getBoundingClientRect(),copy=card.querySelector('.mod-card-main').getBoundingClientRect();
        const controls=[...card.querySelectorAll('.mod-actions button')].map(b=>{const r=b.getBoundingClientRect();return {height:r.height,cy:r.y+r.height/2};});
        return {gap:copy.x-icon.right,iconWidth:icon.width,iconTop:icon.y,copyTop:copy.y,controls};
      }));
      for(const card of cards){assert(card.gap>=15,'Content icon/text gap is at least 15px');equal(card.iconWidth,48,'Icon column fits image');equal(card.iconTop,card.copyTop,'Content top alignment');equal(card.controls[0].height,card.controls[1].height,'Content action heights');equal(card.controls[0].cy,card.controls[1].cy,'Content action alignment');}
      if(zoom===1)await screenshot('content-'+tag);
      const bad=await page.evaluate(()=>[...document.querySelectorAll('button')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0 && el.scrollHeight>el.clientHeight+2 && getComputedStyle(el).overflow!=='hidden';}).map(el=>el.id||el.className));
      assert.deepEqual(bad,[],'No buttons overflow vertically');
      results.push({width,height,zoom,playerCenter:player.cx,canvasCenter:stage.cx,tabHeight:tabs[0].height,searchHeight:search.height,contentGap:cards[0].gap});
    }
    await app.evaluate(({BrowserWindow})=>{const window=BrowserWindow.getAllWindows()[0];window.setSize(1240,760);window.webContents.setZoomFactor(1);});
    await page.locator('[data-view="home"]').click();
    if(await page.locator('#friendsPanelToggle').getAttribute('aria-expanded')!=='true')await page.locator('#friendsPanelToggle').click();
    await screenshot('home-centered');
    assert.deepEqual(errors,[]);
    fs.writeFileSync('.qa/alignment/results.json',JSON.stringify(results,null,2));
    console.log('PASS measured layout: centered player, aligned tabs/counts, search fields/buttons, card icon spacing and actions at four window/zoom combinations.');
  }finally{await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
