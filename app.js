
'use strict';
const $=id=>document.getElementById(id);
const keys=['restInterval','restTarget','absenceAfter','alarmEnabled','alarmAfter','laptopEnabled','laptopAudioMode','laptopTone','laptopPattern','laptopVolume','arduinoEnabled','arduinoPattern','arduinoVolume','earThreshold','showLandmarks','ghostMode'];
const LE=[33,160,158,133,153,144],RE=[362,385,387,263,373,380];
const st={running:false,found:false,closed:false,ear:0,frameAt:0,absentStart:0,closedStart:0,focus:0,session:0,prev:0,alarms:[],samples:[],lastSample:0,alarm:false,priorAlarm:false,testUntil:0,rest:false,restText:'',toneStart:0,lastFile:-1};

/* Full-screen endless runner. Brief blink onsets trigger jumps; long eye closure gives no advantage. */
const GAME_RANK_KEY='apparan-blink-runner-v1';
const game={
  playing:false,nickname:'게스트',points:0,dodges:0,hits:0,
  clock:0,spawnAt:1.7,obstacles:[],y:0,vy:0,
  lastFrameAt:0,lastHudAt:0,lastJumpAt:0,frame:0,
  closedLast:false,readyForBlink:false,flashUntil:0,
  skin:'rudolph',bossActive:false,bossHp:10000,bossMaxHp:10000,
  bossNextAt:25,itemSpawnAt:0,bossItems:[],bossStars:0,bossClears:0,
  bossMessageUntil:0,bossWarningActive:false,bossWarningUntil:0,
  bossEntering:false,bossEntranceUntil:0
};
const BOSS_REQUIRED_STARS=10;
const BOSS_STAR_DAMAGE=1000;
const runnerSkinNames={santa:'산타',rudolph:'루돌프',olaf:'올라프'};
function pickRunnerSkin(){
  const roll=Math.random();
  return roll<0.15?'santa':roll<0.575?'rudolph':'olaf';
}
function readGameRanking(){
  try{const a=JSON.parse(localStorage.getItem(GAME_RANK_KEY)||'[]');return Array.isArray(a)?a.filter(x=>typeof x.name==='string'&&Number.isFinite(x.score)).slice(0,10):[];}
  catch(e){return [];}
}
function renderGameRanking(){
  const list=$('gameRanking');list.replaceChildren();
  const records=readGameRanking();
  if(!records.length){
    const li=document.createElement('li');
    li.textContent='첫 기록을 만들어 봐!';
    list.append(li);return;
  }
  records.forEach((entry,i)=>{
    const li=document.createElement('li');
    li.textContent=(i+1)+'위 '+entry.name+' '+entry.score.toLocaleString()+'점';
    list.append(li);
  });
}
function resetGameRanking(){
  if(game.playing)return;
  if(!window.confirm('이 브라우저의 랭킹을 모두 지울까요?'))return;
  try{localStorage.removeItem(GAME_RANK_KEY);}
  catch(e){notice('랭킹을 지우지 못했어.');return;}
  game.points=game.dodges=game.hits=0;
  renderGameRanking();
  renderGameNumbers();
  notice('랭킹을 초기화했어.');
}
function saveGameRanking(){
  const score=Math.floor(game.points);
  if(score<=0)return;
  const records=readGameRanking(),name=game.nickname;
  const found=records.find(x=>x.name===name);
  if(found)found.score=Math.max(found.score,score);
  else records.push({name,score});
  records.sort((a,b)=>b.score-a.score);
  try{localStorage.setItem(GAME_RANK_KEY,JSON.stringify(records.slice(0,10)));}catch(e){}
  renderGameRanking();
}
function renderGameNumbers(){
  const pts=Math.floor(game.points).toLocaleString();
  $('gameScore').textContent=pts+'점';
  $('gameDodges').textContent=game.dodges+'개';
  $('gameHits').textContent=game.hits+'회';
  $('runnerScore').textContent=pts;
  $('runnerDodges').textContent=String(game.dodges);
  $('runnerHits').textContent=String(game.hits);
}
function jumpGame(){
  if(!game.playing||game.bossWarningActive||game.bossEntering||!st.running||!st.found||performance.now()-st.frameAt>1300)return;
  if(game.y>1||game.vy>0)return;
  if(performance.now()-game.lastJumpAt<250)return;
  game.vy=760;
  game.lastJumpAt=performance.now();
  $('runnerPlayer').classList.add('jumping');
}
function gameEyeUpdate(face,closed){
  if(!game.playing)return;
  if(!face){
    game.closedLast=false;
    game.readyForBlink=false;
    $('runnerEyeStatus').textContent='얼굴 인식 대기';
    return;
  }
  if(!closed)game.readyForBlink=true;
  if(closed&&!game.closedLast&&game.readyForBlink){
    game.readyForBlink=false;
    jumpGame();
  }
  game.closedLast=closed;
  $('runnerEyeStatus').textContent=closed?'눈 감음 · 점프!':'눈 뜸 · 점프 준비';
}
function spawnObstacle(stageWidth){
  const kind=Math.random()<.56?'log':'spikes';
  const width=kind==='log'?56:65;
  const height=kind==='log'?55:64;
  const el=document.createElement('div');
  el.className='runner-obstacle '+kind;
  el.style.width=width+'px';
  el.style.height=height+'px';
  $('runnerObstacles').appendChild(el);
  game.obstacles.push({x:stageWidth+30,width,height,hit:false,passed:false,el});
}
function gameImpact(){
  game.hits+=1;
  game.points=Math.max(0,game.points-100);
  game.flashUntil=performance.now()+850;
  const impact=$('runnerImpact');
  impact.textContent='장애물 충돌  -100점';
  impact.hidden=false;
  $('runnerStage').classList.add('runner-hit');
}

function updateBossHp(){
  $('runnerBossHpText').textContent='보스 HP '+game.bossHp.toLocaleString()+' / 10,000';
  $('runnerBossHpFill').style.width=Math.max(0,100*game.bossHp/game.bossMaxHp)+'%';
  $('runnerBossStars').textContent='별 '+game.bossStars+' / '+BOSS_REQUIRED_STARS;
}
function bossMessage(text,now){
  const el=$('runnerBossMessage');
  el.textContent=text;
  el.hidden=false;
  game.bossMessageUntil=now+1300;
}
function clearBossItems(){
  for(const item of game.bossItems)item.el.remove();
  game.bossItems=[];
}
function startBossWarning(){
  game.bossWarningActive=true;
  game.bossWarningUntil=game.clock+2.7;
  game.bossNextAt=Infinity;
  // Freeze the stage during the boss entrance, then begin a fresh round.
  game.y=0;game.vy=0;
  $('runnerPlayer').style.bottom='var(--runner-ground)';
  $('runnerPlayer').classList.remove('jumping');
  $('runnerBossWarning').hidden=false;
  $('runnerBossCountdown').textContent='3';
  playBossCue(); // The full 6-second clip continues through the portal entrance.
}
function updateBossWarning(now){
  if(!game.bossWarningActive)return false;
  const remaining=game.bossWarningUntil-game.clock;
  if(remaining>0){
    const next=String(Math.ceil(remaining));
    if($('runnerBossCountdown').textContent!==next)$('runnerBossCountdown').textContent=next;
    return true;
  }
  game.bossWarningActive=false;
  $('runnerBossWarning').hidden=true;
  startBossBattle(now);
  return true;
}
function startBossBattle(now){
  game.bossActive=true;
  game.bossEntering=true;
  game.bossEntranceUntil=game.clock+2.2;
  game.bossHp=game.bossMaxHp;
  game.bossStars=0;
  game.itemSpawnAt=Infinity;
  game.spawnAt=Infinity;
  game.bossNextAt=Infinity;
  for(const obstacle of game.obstacles)obstacle.el.remove();
  game.obstacles=[];
  const boss=$('runnerBoss');
  const portal=$('runnerBossPortal');
  portal.hidden=false;
  portal.classList.remove('portal-opening');
  boss.hidden=false;
  boss.classList.remove('boss-emerging');
  // Restart CSS entrance animation for each new encounter.
  void portal.offsetWidth;
  portal.classList.add('portal-opening');
  boss.classList.add('boss-emerging');
  $('runnerBossHpWrap').hidden=true;
  $('runnerStage').classList.add('boss-active');
  updateBossHp();
}
function updateBossEntrance(now){
  if(!game.bossEntering)return false;
  if(game.clock<game.bossEntranceUntil)return true;
  game.bossEntering=false;
  $('runnerBossPortal').hidden=true;
  $('runnerBossPortal').classList.remove('portal-opening');
  $('runnerBoss').classList.remove('boss-emerging');
  $('runnerBossHpWrap').hidden=false;
  game.spawnAt=game.clock+1.1;
  game.itemSpawnAt=game.clock+1.6;
  bossMessage('포탈에서 산타 보스 등장! 황금별 10개를 모아라!',now);
  return true;
}
function endBossBattle(now){
  game.bossActive=false;
  game.bossEntering=false;
  $('runnerBossPortal').hidden=true;
  $('runnerBossPortal').classList.remove('portal-opening');
  $('runnerBoss').classList.remove('boss-emerging');
  game.bossClears++;
  game.bossNextAt=game.clock+48;
  game.spawnAt=game.clock+2.0;
  game.points+=1500;
  $('runnerBoss').hidden=true;
  $('runnerBossHpWrap').hidden=true;
  $('runnerStage').classList.remove('boss-active');
  clearBossItems();
  bossMessage('보스 처치! +1,500점',now);
  saveGameRanking();
}
function collectBossStar(now){
  if(!game.bossActive)return;
  game.bossStars++;
  game.bossHp=Math.max(0,game.bossHp-BOSS_STAR_DAMAGE);
  updateBossHp();
  if(game.bossHp<=0){endBossBattle(now);return;}
  bossMessage('황금별 획득! 보스 -1,000 HP',now);
  $('runnerBoss').classList.remove('boss-damaged');
  void $('runnerBoss').offsetWidth;
  $('runnerBoss').classList.add('boss-damaged');
}
function spawnBossItem(stage){
  const el=document.createElement('div');
  el.className='runner-star-item';
  const size=48;
  const lift=Math.min(145,Math.max(100,stage.clientHeight-110))-Math.random()*18;
  el.style.bottom='calc(var(--runner-ground) + '+Math.round(lift)+'px)';
  $('runnerItems').appendChild(el);
  game.bossItems.push({x:stage.clientWidth+24,size,lift,el});
}

function gameFrame(now){
  if(!game.playing)return;
  const dt=Math.min(.05,Math.max(0,(now-game.lastFrameAt)/1000));
  game.lastFrameAt=now;
  game.frame=requestAnimationFrame(gameFrame);
  const face=st.running&&st.found&&now-st.frameAt<1300;
  $('runnerPause').hidden=face;
  if(!face){
    $('runnerEyeStatus').textContent='얼굴을 카메라에 보여줘';
    return;
  }
  const stage=$('runnerStage'),player=$('runnerPlayer');
  game.clock+=dt;
  if(!game.bossActive&&!game.bossWarningActive&&game.clock>=game.bossNextAt)startBossWarning();
  if(updateBossWarning(now))return;
  if(updateBossEntrance(now))return;
  game.points+=15*dt;
  // Longer flight (about 1.05 seconds) with a ceiling on small screens.
  game.vy-=1450*dt;
  game.y=Math.max(0,Math.min(Math.max(70,stage.clientHeight-210),game.y+game.vy*dt));
  if(game.y===0){
    game.vy=0;
    player.classList.remove('jumping');
  }
  player.style.bottom='calc(var(--runner-ground) + '+Math.round(game.y)+'px)';
  const left=player.offsetLeft+13,right=player.offsetLeft+player.offsetWidth-13;
  const speed=Math.min(380,240+game.clock*.65);
  if(game.bossActive&&game.clock>=game.itemSpawnAt){
    spawnBossItem(stage);
    // Fewer collectible stars: approximately one every 3.3 to 4.4 seconds.
    game.itemSpawnAt=game.clock+3.3+Math.random()*1.1;
  }
  // Obstacles keep appearing during the boss fight, too.
  if(game.clock>=game.spawnAt){
    spawnObstacle(stage.clientWidth);
    game.spawnAt=game.clock+(game.bossActive
      ? 1.7+Math.random()*.65
      : Math.max(1.52,2.15-game.clock*.003)+Math.random()*.65);
  }
  for(let i=game.obstacles.length-1;i>=0;i--){
    const obstacle=game.obstacles[i];
    obstacle.x-=speed*dt;
    obstacle.el.style.transform='translate3d('+Math.round(obstacle.x)+'px,0,0)';
    if(!obstacle.hit&&obstacle.x+obstacle.width-8>left&&obstacle.x+9<right&&game.y<obstacle.height-9){
      obstacle.hit=true;
      gameImpact();
    }
    if(!obstacle.passed&&obstacle.x+obstacle.width<left){
      obstacle.passed=true;
      if(!obstacle.hit)game.dodges+=1;
    }
    if(obstacle.x+obstacle.width< -5){
      obstacle.el.remove();
      game.obstacles.splice(i,1);
    }
  }
  if(game.bossActive){
    for(let i=game.bossItems.length-1;i>=0;i--){
      const item=game.bossItems[i];
      item.x-=speed*dt;
      item.el.style.transform='translate3d('+Math.round(item.x)+'px,0,0)';
      const xOverlap=item.x+item.size>left&&item.x<right;
      const yOverlap=item.lift<game.y+player.offsetHeight&&item.lift+item.size>game.y;
      if(xOverlap&&yOverlap){
        item.el.remove();
        game.bossItems.splice(i,1);
        collectBossStar(now);
        if(!game.bossActive)break;
        continue;
      }
      if(item.x+item.size< -10){
        item.el.remove();
        game.bossItems.splice(i,1);
      }
    }
  }
  if(!$('runnerImpact').hidden&&now>game.flashUntil){
    $('runnerImpact').hidden=true;
    stage.classList.remove('runner-hit');
  }
  if(!$('runnerBossMessage').hidden&&now>game.bossMessageUntil){
    $('runnerBossMessage').hidden=true;
  }
  if(now-game.lastHudAt>75){
    renderGameNumbers();
    game.lastHudAt=now;
  }
}
function finishGame(message='게임 종료'){
  if(!game.playing)return;
  game.playing=false;
  cancelAnimationFrame(game.frame);
  stopBossCue();
  $('runnerOverlay').hidden=true;
  document.body.classList.remove('runner-playing');
  const preview=$('runnerCameraPreview');
  preview.pause();
  preview.srcObject=null;
  $('runnerObstacles').replaceChildren();
  game.bossWarningActive=false;
  game.bossEntering=false;
  $('runnerBossWarning').hidden=true;
  $('runnerBossPortal').hidden=true;
  $('runnerBossPortal').classList.remove('portal-opening');
  $('runnerBoss').classList.remove('boss-emerging');
  clearBossItems();
  $('runnerBoss').hidden=true;
  $('runnerBossHpWrap').hidden=true;
  $('runnerBossMessage').hidden=true;
  $('runnerStage').classList.remove('boss-active');
  $('runnerImpact').hidden=true;
  $('runnerStage').classList.remove('runner-hit');
  $('gameToggle').textContent='전체 화면으로 게임 시작';
  renderGameNumbers();
  saveGameRanking();
  notice(message+' · '+Math.floor(game.points).toLocaleString()+'점');
}
function toggleGame(){
  if(game.playing){finishGame();return;}
  if(!st.running){notice('먼저 카메라를 켜줘.');return;}
  activateSound().catch(()=>{});
  loadBossCue();
  game.playing=true;
  game.nickname=$('gameNickname').value.trim().slice(0,12)||'게스트';
  game.points=0;game.dodges=0;game.hits=0;
  game.clock=0;game.spawnAt=1.7;game.obstacles=[];
  game.skin=pickRunnerSkin();
  game.bossActive=false;game.bossHp=10000;game.bossMaxHp=10000;
  game.bossNextAt=25;game.itemSpawnAt=0;game.bossStars=0;game.bossClears=0;
  game.bossMessageUntil=0;game.bossWarningActive=false;game.bossWarningUntil=0;
  game.bossEntering=false;game.bossEntranceUntil=0;
  $('runnerBossWarning').hidden=true;
  $('runnerBossPortal').hidden=true;
  $('runnerBossPortal').classList.remove('portal-opening');
  clearBossItems();
  game.y=0;game.vy=0;game.lastJumpAt=0;game.lastHudAt=0;
  game.flashUntil=0;game.closedLast=!!st.closed;
  game.readyForBlink=!!st.found&&!st.closed;
  $('runnerObstacles').replaceChildren();
  const player=$('runnerPlayer');
  player.className='runner-player skin-'+game.skin;
  player.setAttribute('aria-label','달리는 '+runnerSkinNames[game.skin]+' 캐릭터');
  player.style.bottom='var(--runner-ground)';
  $('runnerHeroName').textContent=runnerSkinNames[game.skin];
  $('runnerBoss').hidden=true;
  $('runnerBoss').classList.remove('boss-emerging');
  $('runnerBossHpWrap').hidden=true;
  $('runnerBossMessage').hidden=true;
  $('runnerStage').classList.remove('boss-active');
  updateBossHp();
  $('runnerImpact').hidden=true;
  $('runnerPause').hidden=true;
  $('runnerEyeStatus').textContent=st.found?'눈 뜸 · 점프 준비':'얼굴 인식 대기';
  document.body.classList.add('runner-playing');
  $('runnerOverlay').hidden=false;
  $('gameToggle').textContent='게임 진행 중';
  const preview=$('runnerCameraPreview');
  preview.srcObject=camera;
  preview.play().catch(()=>{});
  game.lastFrameAt=performance.now();
  renderGameNumbers();
  game.frame=requestAnimationFrame(gameFrame);
}
function gameTick(now,face){
  if(game.playing&&!st.running)finishGame('카메라 연결 종료');
}

let camera=null,mesh=null,busy=false,port=null,connected=false,serialQueue=Promise.resolve(),lastPacket='',lastPacketAt=0;
let ac=null,osc=null,gain=null,audioFile=null,audioUrl=null,noticeTimer=null;
let audioStartPending=false;
const BOSS_CUE_URL='boss-warning.webm';
let bossCueBuffer=null,bossCueLoading=null,bossCueSource=null,bossCueFallback=null;
function loadBossCue(){
  if(bossCueLoading)return bossCueLoading;
  bossCueLoading=(async()=>{
    try{
      const response=await fetch(BOSS_CUE_URL);
      if(!response.ok)throw Error('audio unavailable');
      const bytes=await response.arrayBuffer();
      if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return false;ac=new C();}
      bossCueBuffer=await ac.decodeAudioData(bytes);
      return true;
    }catch(e){return false;}
  })();
  return bossCueLoading;
}
function playBossCue(){
  const volume=Math.min(.8,Math.max(0,n('laptopVolume')/100));
  if(bossCueBuffer&&ac&&ac.state==='running'){
    try{
      if(bossCueSource){try{bossCueSource.stop()}catch(e){}}
      const src=ac.createBufferSource(),level=ac.createGain();
      src.buffer=bossCueBuffer;
      level.gain.value=volume;
      src.connect(level);level.connect(ac.destination);
      src.onended=()=>{if(bossCueSource===src)bossCueSource=null;};
      src.start();
      bossCueSource=src;
      return;
    }catch(e){}
  }
  if(!bossCueFallback){bossCueFallback=new Audio(BOSS_CUE_URL);bossCueFallback.preload='auto';}
  bossCueFallback.currentTime=0;
  bossCueFallback.volume=volume;
  bossCueFallback.play().catch(()=>{notice('보스 경고음이 차단됐어. 소리 권한을 확인해.');});
}
function stopBossCue(){
  if(bossCueSource){try{bossCueSource.stop()}catch(e){}bossCueSource=null;}
  if(bossCueFallback){bossCueFallback.pause();bossCueFallback.currentTime=0;}
}
let buzzerTestUntil=0;
const n=id=>Number($(id).value),on=id=>$(id).checked;
const stamp=s=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,'0')).join(':');
function notice(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').classList.remove('show'),3800);}
function status(t){$('modelStatus').textContent=t;}
function save(){const data={theme:document.body.dataset.theme};for(const k of keys)data[k]=$(k).type==='checkbox'?on(k):$(k).value;try{localStorage.setItem('apparan-settings-v1',JSON.stringify(data));}catch(e){}}
function restore(){try{const data=JSON.parse(localStorage.getItem('apparan-settings-v1')||'{}');for(const k of keys){const v=data[k],el=$(k);if(v===undefined)continue;if(el.type==='checkbox')el.checked=!!v;else if(el.type==='range'&&Number(v)>=Number(el.min)&&Number(v)<=Number(el.max))el.value=v;else if(el.tagName==='SELECT'&&Array.from(el.options).some(o=>o.value===String(v)))el.value=v;}if(data.theme==='dark')document.body.dataset.theme='dark';}catch(e){}}
function refresh(){for(const [k,unit] of Object.entries({restInterval:'분',restTarget:'분',absenceAfter:'초',alarmAfter:'초',laptopVolume:'%',arduinoVolume:'%',earThreshold:''}))$(k+'Out').textContent=$(k).value+unit;
document.querySelectorAll('.theme-btn').forEach(x=>x.classList.toggle('active',x.dataset.target===document.body.dataset.theme));
$('laptopFileGroup').hidden=$('laptopAudioMode').value!=='file';
$('laptopTone').disabled=!on('laptopEnabled')||$('laptopAudioMode').value==='file';
for(const k of ['laptopAudioMode','laptopPattern','laptopVolume','laptopFile'])$(k).disabled=!on('laptopEnabled');
for(const k of ['arduinoPattern','arduinoVolume'])$(k).disabled=!on('arduinoEnabled');
updateGhost(st.alarm);
}
let ghostPhotoUrl=null;
let ghostVisibleUntil=0;
const GHOST_HOLD_MS=1800;
function updateGhost(active,clearImmediately=false){
  const mode=$('ghostMode').value;
  const now=performance.now();
  // Keep the picture visible for 1.8 seconds after the alarm ends.
  if(clearImmediately||mode==='off')ghostVisibleUntil=0;
  else if(active)ghostVisibleUntil=now+GHOST_HOLD_MS;
  const fullScreen=mode!=='off'&&(active||now<ghostVisibleUntil);
  const show=mode==='always'||(mode==='alarm'&&fullScreen);
  const display=$('ghostDisplay');
  // Move to document body so the camera frame cannot crop the full-screen alert.
  const target=fullScreen?document.body:$('videoFrame');
  if(display.parentElement!==target)target.appendChild(display);
  display.hidden=!show;
  display.classList.toggle('alert',fullScreen);
}
function setGhostPhoto(file){
  if(!file)return;
  if(file.size>6*1024*1024||!/\.(png|jpe?g|webp)$/i.test(file.name)||!['image/png','image/jpeg','image/webp'].includes(file.type)){
    notice('6MB 이하 PNG·JPG·WEBP 사진만 가능해.');
    return;
  }
  if(ghostPhotoUrl)URL.revokeObjectURL(ghostPhotoUrl);
  ghostPhotoUrl=URL.createObjectURL(file);
  $('ghostPhoto').src=ghostPhotoUrl;
  $('ghostFileInfo').textContent='선택된 사진: '+file.name+' · 새로고침 시 다시 선택해.';
  notice('귀신사진이 변경됐어.');
}
function resetGhostPhoto(){
  $('ghostPhoto').src='ghost.svg';
  if(ghostPhotoUrl)URL.revokeObjectURL(ghostPhotoUrl);
  ghostPhotoUrl=null;
  $('ghostFile').value='';
  $('ghostFileInfo').textContent='기본 그림 사용 중 · 사진은 업로드되지 않아요.';
  notice('기본 귀신 그림으로 돌아왔어.');
}
function ratio(points,inds,w,h){const d=(a,b)=>Math.hypot((points[a].x-points[b].x)*w,(points[a].y-points[b].y)*h),horizontal=d(inds[0],inds[3]);return horizontal>1?(d(inds[1],inds[5])+d(inds[2],inds[4]))/(2*horizontal):1;}
function received(r){if(!st.running)return;const v=$('cameraVideo'),pts=r.multiFaceLandmarks&&r.multiFaceLandmarks[0];st.frameAt=performance.now();st.found=false;st.closed=false;
if(pts&&v.videoWidth){const l=ratio(pts,LE,v.videoWidth,v.videoHeight),rr=ratio(pts,RE,v.videoWidth,v.videoHeight);st.ear=(l+rr)/2;st.closed=l<n('earThreshold')&&rr<n('earThreshold');st.found=true;}
gameEyeUpdate(st.found,st.closed);
const canvas=$('cameraCanvas');if(!v.videoWidth)return;canvas.width=v.videoWidth;canvas.height=v.videoHeight;const ctx=canvas.getContext('2d');if(pts&&on('showLandmarks')){ctx.fillStyle='#6bdff6';for(const i of LE.concat(RE)){ctx.beginPath();ctx.arc(pts[i].x*canvas.width,pts[i].y*canvas.height,3,0,7);ctx.fill();}}}
async function model(){if(mesh)return;if(typeof FaceMesh==='undefined')throw Error('MediaPipe 불러오기 실패. 인터넷을 확인해.');mesh=new FaceMesh({locateFile:f=>'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4/'+f});mesh.setOptions({maxNumFaces:1,refineLandmarks:true,minDetectionConfidence:.5,minTrackingConfidence:.5});mesh.onResults(received);}
async function cameraLoop(){while(st.running){if(!busy&&$('cameraVideo').readyState>=2){busy=true;try{await mesh.send({image:$('cameraVideo')});status('AI 분석 중');}catch(e){notice('AI 분석 오류: '+e.message);stopCamera();}finally{busy=false;}}await new Promise(ok=>requestAnimationFrame(ok));}}
async function startCamera(){if(st.running)return;if(!navigator.mediaDevices?.getUserMedia||!isSecureContext){notice('HTTPS 접속에서 카메라를 사용할 수 있어.');return;}$('startCamera').disabled=true;try{await activateSound();await model();camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:960}},audio:false});const video=$('cameraVideo');video.srcObject=camera;await video.play();video.style.display='block';$('videoPlaceholder').hidden=true;$('videoNote').textContent='분석 중';$('stopCamera').disabled=false;st.running=true;st.prev=performance.now();st.frameAt=st.prev;status('AI 분석 중');cameraLoop();}catch(e){notice('카메라 오류: '+e.message);status('카메라 대기');$('startCamera').disabled=false;}}
function stopCamera(){buzzerTestUntil=0;finishGame('카메라가 종료됐어.');st.running=false;st.found=false;st.closed=false;st.absentStart=0;st.closedStart=0;st.alarm=false;st.testUntil=0;updateGhost(false,true);if(camera)camera.getTracks().forEach(t=>t.stop());camera=null;const v=$('cameraVideo');v.pause();v.srcObject=null;v.style.display='none';$('videoPlaceholder').hidden=false;$('videoNote').textContent='카메라 꺼짐';$('startCamera').disabled=false;$('stopCamera').disabled=true;stopSound();send('0\n',true);status('AI 준비 완료');}
async function activateSound(){if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(C)ac=new C();}if(ac?.state==='suspended')await ac.resume();}
function stopTone(){if(!osc)return;try{osc.stop();osc.disconnect();gain.disconnect();}catch(e){}osc=null;gain=null;}
function stopSound(){stopTone();audioStartPending=false;if(audioFile){audioFile.pause();audioFile.currentTime=0;}}
function pulse(p,ms){if(p===0)return ms%1100<170||(ms%1100>=340&&ms%1100<510);if(p===1)return ms%700<360;if(p===2)return ms%1400<960;return true;}
function sound(active,now){
  const enabled=on('laptopEnabled')&&n('laptopVolume')>0;
  const fileMode=$('laptopAudioMode').value==='file'&&audioFile;
  if(fileMode&&enabled){
    stopTone();
    audioFile.volume=n('laptopVolume')/100;
    // A triggered media clip always plays to the end, even if the eyes reopen.
    // Restart only after the file naturally finishes and the alarm remains active.
    if(active&&(audioFile.paused||audioFile.ended)&&!audioStartPending){
      audioStartPending=true;
      audioFile.currentTime=0;
      audioFile.play().then(()=>{audioStartPending=false;}).catch(()=>{
        audioStartPending=false;
        if(!audioPlaybackWarned){audioPlaybackWarned=true;notice('음성 재생이 차단됐어. 미리 듣기로 소리를 허용해.');}
      });
    }
    return;
  }
  if(!active||!enabled){stopSound();return;}
  if(audioFile&&!audioFile.paused)audioFile.pause();
  const phase=now-st.toneStart,p=n('laptopPattern');
  if(!pulse(p,phase)||!ac||ac.state!=='running'){stopTone();return;}
  if(!osc){osc=ac.createOscillator();gain=ac.createGain();osc.connect(gain);gain.connect(ac.destination);osc.start();}
  const hz=[1050,600,1650,(Math.floor(phase/250)%2?1500:840)][n('laptopTone')];
  osc.frequency.setTargetAtTime(hz,ac.currentTime,.02);
  gain.gain.setTargetAtTime(Math.min(.12,.11*n('laptopVolume')/100),ac.currentTime,.02);
}
function packet(active){if(!active||!on('arduinoEnabled'))return '0\n';return 'S,0,'+n('arduinoPattern')+','+n('arduinoVolume')+'\n';}
function send(msg,force=false){if(!connected||!port?.writable)return;const now=performance.now();if(!force&&msg===lastPacket&&now-lastPacketAt<400)return;lastPacket=msg;lastPacketAt=now;serialQueue=serialQueue.catch(()=>{}).then(async()=>{if(!connected||!port?.writable)return;const writer=port.writable.getWriter();try{await writer.write(new TextEncoder().encode(msg));}finally{writer.releaseLock();}}).catch(()=>{notice('아두이노 통신이 끊겼어. USB를 확인해.');setConnected(false);});}
function setConnected(v){connected=v;$('serialLight').classList.toggle('active',v);$('serialStatus').textContent=v?'아두이노 연결됨':'연결 안 됨';$('connectSerial').textContent=v?'USB 아두이노 연결 해제':'USB 아두이노 연결';$('testArduinoBuzzer').disabled=!v;if(!v)buzzerTestUntil=0;}
async function connectSerial(){if(connected){send('0\n',true);await serialQueue.catch(()=>{});setConnected(false);try{await port.close();}catch(e){}port=null;return;}if(!navigator.serial||!isSecureContext){notice('Chrome·Edge HTTPS에서 USB 연결이 가능해.');return;}try{port=await navigator.serial.requestPort();await port.open({baudRate:9600});setConnected(true);notice('아두이노 연결됨');setTimeout(()=>send('0\n',true),1800);}catch(e){if(e.name!=='NotFoundError')notice('USB 연결 실패: '+e.message);setConnected(false);}}
function tick(){const now=performance.now(),dt=st.prev?Math.max(0,Math.min(.5,(now-st.prev)/1000)):0;st.prev=now;const face=st.running&&st.found&&now-st.frameAt<1300;let secs=0,absent=0;
if(st.running&&face){if(st.absentStart){if(now-st.absentStart>=n('absenceAfter')*1000+n('restTarget')*60000){st.session=0;st.rest=false;st.alarms=[];}st.absentStart=0;}st.focus+=dt;st.session+=dt;if(st.closed){if(!st.closedStart)st.closedStart=now;secs=(now-st.closedStart)/1000;}else st.closedStart=0;if(now-st.lastSample>250){st.samples.push([now,st.closed]);st.lastSample=now;}}
else{st.closedStart=0;if(st.running){if(!st.absentStart)st.absentStart=now;absent=(now-st.absentStart)/1000;if(absent<n('absenceAfter')){st.focus+=dt;st.session+=dt;}}}
st.samples=st.samples.filter(s=>now-s[0]<60000);st.alarms=st.alarms.filter(t=>now-t<600000);const proportion=st.samples.length?st.samples.filter(x=>x[1]).length/st.samples.length:0;
const detected=face&&secs>=n('alarmAfter')&&!game.playing;if(detected&&!st.priorAlarm)st.alarms.push(now);st.priorAlarm=detected;
if(!st.rest&&st.running){if(st.session>=n('restInterval')*60){st.rest=true;st.restText='공부 시간이 길어졌어. 쉬어 가자.';}else if(st.alarms.length>=2){st.rest=true;st.restText='눈 감김 경고가 반복됐어. 휴식을 권장해.';}else if(st.session>=30&&st.samples.length>=30&&proportion>=.22){st.rest=true;st.restText='눈 감김 비율이 높아. 휴식을 권장해.';}}
gameTick(now,face,dt);
const active=(on('alarmEnabled')&&detected)||st.testUntil>now;if(active&&!st.alarm){st.toneStart=now;st.lastFile=-1;}st.alarm=active;sound(active,now);send(packet(active||buzzerTestUntil>now));updateGhost(active);
$('focusTotal').textContent=stamp(st.focus);$('focusSession').textContent=stamp(st.session);$('closedRatio').textContent=Math.round(proportion*100)+'%';$('alarmCount').textContent=st.alarms.length+'회';$('closedFor').textContent=secs.toFixed(1)+'초';$('absentFor').textContent=absent.toFixed(1)+'초';$('earValue').textContent=face?st.ear.toFixed(3):'—';
const pill=$('eyeState');pill.className='state-pill';pill.textContent=!st.running?'대기 중':!face?'얼굴 미인식':detected?'경고':st.closed?'눈 감김':'눈 뜸';pill.classList.add(!st.running?'idle':!face||st.closed?'warn':detected?'alarm':'good');
const light=$('statusLight');light.className='status-dot';$('studyState').textContent=!st.running?'분석 준비 중':!face&&absent>=n('absenceAfter')?'자리 이탈 · 타이머 정지':active?'눈 감김 경고':!face?'얼굴 인식 대기':'공부 시간 측정 중';$('statusDescription').textContent=!st.running?'카메라를 켜면 기록해.':active?'눈을 뜨면 경고음이 멈춰.':!face?'얼굴이 보이면 기록을 계속해.':'공부 시간을 기록 중이야.';$('focusDesc').textContent=face?'집중 시간 측정 중':'얼굴 인식 대기';if(active)light.classList.add('danger');else if(face)light.classList.add('active');
$('restCard').classList.toggle('alert',st.rest);$('restTitle').textContent=st.rest?'휴식할 시간이야.':'집중 시간을 기록 중이야.';$('restReason').textContent=st.rest?st.restText:'휴식 시점이나 반복 경고를 감지해.';$('restProgress').style.width=Math.min(100,st.session/(n('restInterval')*60)*100)+'%';$('restProgressText').textContent=st.rest?'권장 휴식 '+n('restTarget')+'분':'다음 추천까지 '+Math.max(0,Math.ceil((n('restInterval')*60-st.session)/60))+'분';
}
restore();refresh();keys.forEach(k=>$(k).addEventListener($(k).type==='range'?'input':'change',()=>{refresh();save();send(packet(st.alarm),true);}));
document.querySelectorAll('.theme-btn').forEach(b=>b.addEventListener('click',()=>{document.body.dataset.theme=b.dataset.target;refresh();save();}));
$('gameToggle').addEventListener('click',toggleGame);
$('runnerExit').addEventListener('click',()=>finishGame());
$('runnerJump').addEventListener('click',jumpGame);
document.addEventListener('keydown',e=>{
  if(!game.playing)return;
  if(e.key==='Escape'){finishGame();return;}
  if((e.code==='Space'||e.code==='ArrowUp')&&!e.repeat){
    e.preventDefault();
    jumpGame();
  }
});
renderGameRanking();renderGameNumbers();
$('ghostFile').addEventListener('change',e=>setGhostPhoto(e.target.files?.[0]));
$('ghostReset').addEventListener('click',resetGhostPhoto);
$('testArduinoBuzzer').addEventListener('click',()=>{
  if(!connected){notice('먼저 USB 아두이노를 연결해.');return;}
  if(!on('arduinoEnabled')){notice('아두이노 소리 사용을 켜줘.');return;}
  if(n('arduinoVolume')<=0){notice('아두이노 음량을 올려줘.');return;}
  buzzerTestUntil=performance.now()+4000;
  send(packet(true),true);
  notice('4초 동안 부저 단독 시험 중이야.');
});
$('startCamera').addEventListener('click',startCamera);$('stopCamera').addEventListener('click',stopCamera);$('connectSerial').addEventListener('click',connectSerial);

let audioPreview=null;
let mediaLinkCheck=0;
let audioPlaybackWarned=false;
const MEDIA_LINK_STORE='apparan-direct-media-link-v1';
function selectLaptopMedia(url,label){
  if(audioPreview){audioPreview.pause();audioPreview=null;}
  if(audioFile){audioFile.pause();audioFile.currentTime=0;}
  if(audioUrl?.startsWith('blob:'))URL.revokeObjectURL(audioUrl);
  audioUrl=url;
  audioStartPending=false;
  audioFile=new Audio(url);
  audioFile.preload='auto';
  audioPlaybackWarned=false;
  audioFile.addEventListener('error',()=>{
    if(audioUrl===url)notice('링크 재생 실패: 직접 재생되는 영상·음성 주소를 사용해.');
  });
  $('laptopEnabled').checked=true;
  $('laptopAudioMode').value='file';
  $('laptopFileInfo').textContent=label;
  $('quickLaptopInfo').textContent=label+' · 노트북 경고음에 적용됨';
  refresh();save();
}
async function applyLaptopMediaLink(){
  let parsed;
  try{parsed=new URL($('laptopMediaLink').value.trim());}
  catch(e){$('laptopMediaLinkInfo').textContent='올바른 HTTPS 링크를 입력해.';return;}
  if(parsed.protocol!=='https:'){$('laptopMediaLinkInfo').textContent='HTTPS 주소만 지원해.';return;}
  if(/(^\.|^|\.)(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com)$/.test(parsed.hostname.toLowerCase())){
    $('laptopMediaLinkInfo').textContent='영상 시청 페이지 대신 MP4 등의 직접 파일 주소를 넣어.';
    return;
  }
  const url=parsed.href,check=++mediaLinkCheck,button=$('applyLaptopMediaLink');
  button.disabled=true;
  $('laptopMediaLinkInfo').textContent='링크 재생 가능 여부를 확인하고 있어.';
  const probe=new Audio();
  probe.preload='metadata';
  const playable=await new Promise(resolve=>{
    let finished=false;
    const timeout=setTimeout(()=>finish(false),12000);
    function finish(ok){
      if(finished)return;
      finished=true;
      clearTimeout(timeout);
      probe.removeEventListener('loadedmetadata',ready);
      probe.removeEventListener('error',failed);
      probe.removeAttribute('src');
      probe.load();
      resolve(ok);
    }
    function ready(){finish(true);}
    function failed(){finish(false);}
    probe.addEventListener('loadedmetadata',ready);
    probe.addEventListener('error',failed);
    probe.src=url;
    probe.load();
  });
  if(check!==mediaLinkCheck)return;
  button.disabled=false;
  if(!playable){
    $('laptopMediaLinkInfo').textContent='재생 확인 실패: MP4·WEBM·MP3 등의 직접 링크를 넣어.';
    return;
  }
  selectLaptopMedia(url,'링크에서 불러온 영상·음성');
  try{localStorage.setItem(MEDIA_LINK_STORE,url);}catch(e){}
  $('laptopMediaLinkInfo').textContent='링크 적용 완료! 미리 듣기로 확인해.';
  notice('영상·음성 링크를 노트북 경고음에 적용했어.');
}
function restoreLaptopMediaLink(){
  try{
    const saved=localStorage.getItem(MEDIA_LINK_STORE);
    if(!saved||!saved.startsWith('https://'))return;
    $('laptopMediaLink').value=saved;
    audioUrl=saved;
    audioStartPending=false;
    audioFile=new Audio(saved);
    audioFile.preload='auto';
    $('laptopMediaLinkInfo').textContent='저장된 링크가 있어. 미리 듣기로 확인해.';
    $('laptopFileInfo').textContent='저장된 영상·음성 링크';
    $('quickLaptopInfo').textContent='저장된 영상·음성 링크';
  }catch(e){}
}
$('useBuiltInAlert').addEventListener('click',()=>{
  const url=new URL(BOSS_CUE_URL,location.href).href;
  selectLaptopMedia(url,'공습경보 경고음 · 약 6초 전체 재생');
  try{localStorage.setItem(MEDIA_LINK_STORE,url);}catch(e){}
  $('laptopMediaLink').value=url;
  $('laptopMediaLinkInfo').textContent='공습경보 경고음 적용 완료!';
  notice('공습경보 전체 음성을 설정했어.');
});
$('applyLaptopMediaLink').addEventListener('click',applyLaptopMediaLink);
$('laptopMediaLink').addEventListener('keydown',e=>{if(e.key==='Enter')applyLaptopMediaLink();});
restoreLaptopMediaLink();
if(!audioUrl){
  audioUrl=new URL(BOSS_CUE_URL,location.href).href;
  audioFile=new Audio(audioUrl);
  audioFile.preload='auto';
  $('laptopFileInfo').textContent='기본 경고음: 공습경보 (약 6초)';
  $('quickLaptopInfo').textContent='공습경보 6초 전체 음성이 준비됐어. 적용 버튼으로 켜줘.';
}
loadBossCue();
function setLaptopVoice(f){
  if(!f)return;
  if(f.size>10*1024*1024||!/\.(mp3|wav|mp4|webm)$/i.test(f.name)){notice('10MB 이하 MP3·WAV·MP4·WEBM만 가능해.');return;}
  mediaLinkCheck+=1;
  $('applyLaptopMediaLink').disabled=false;
  try{localStorage.removeItem(MEDIA_LINK_STORE);}catch(e){}
  $('laptopMediaLink').value='';
  $('laptopMediaLinkInfo').textContent='업로드한 음성 파일을 사용 중이야.';
  selectLaptopMedia(URL.createObjectURL(f),'선택된 음성: '+f.name);
  notice('노트북 경고 음성이 변경됐어.');
}
$('laptopFile').addEventListener('change',e=>setLaptopVoice(e.target.files?.[0]));
$('quickLaptopFile').addEventListener('change',e=>setLaptopVoice(e.target.files?.[0]));
$('previewVoice').addEventListener('click',async()=>{
  if(!audioUrl){notice('먼저 음성 파일이나 영상·음성 링크를 적용해.');return;}
  try{
    await activateSound();
    if(audioPreview)audioPreview.pause();
    audioPreview=new Audio(audioUrl);
    audioPreview.volume=n('laptopVolume')/100;
    await audioPreview.play();
  }catch(e){notice('미리 듣기 실패: 브라우저 소리 권한을 확인해.');}
});
$('testAlarm').addEventListener('click',async()=>{await activateSound();st.testUntil=performance.now()+3000;st.toneStart=performance.now();st.lastFile=-1;notice('3초간 경고를 시험해.');});
$('resetRanking').addEventListener('click',resetGameRanking);
window.addEventListener('storage',e=>{
  if(e.key===GAME_RANK_KEY)renderGameRanking();
});
if(location.hash==='#resetRanking'){
  history.replaceState(null,'',location.pathname+location.search+'#gamePanel');
  $('gamePanel').scrollIntoView({block:'center'});
  resetGameRanking();
}
window.addEventListener('beforeunload',()=>{if(game.playing)saveGameRanking();stopSound();send('0\n',true);if(ghostPhotoUrl)URL.revokeObjectURL(ghostPhotoUrl);});
setInterval(tick,100);status('AI 준비 완료');
