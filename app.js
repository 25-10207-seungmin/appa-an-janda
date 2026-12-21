
'use strict';
const $=id=>document.getElementById(id);
const keys=['restInterval','restTarget','absenceAfter','alarmEnabled','alarmAfter','laptopEnabled','laptopAudioMode','laptopTone','laptopPattern','laptopVolume','arduinoEnabled','arduinoMode','arduinoTone','arduinoPattern','arduinoVolume','earThreshold','showLandmarks','ghostMode'];
const LE=[33,160,158,133,153,144],RE=[362,385,387,263,373,380];
const st={running:false,found:false,closed:false,ear:0,frameAt:0,absentStart:0,closedStart:0,focus:0,session:0,prev:0,alarms:[],samples:[],lastSample:0,alarm:false,priorAlarm:false,testUntil:0,rest:false,restText:'',toneStart:0,lastFile:-1};

let camera=null,mesh=null,busy=false,port=null,connected=false,serialQueue=Promise.resolve(),lastPacket='',lastPacketAt=0;
let ac=null,osc=null,gain=null,audioFile=null,audioUrl=null,noticeTimer=null;
const n=id=>Number($(id).value),on=id=>$(id).checked;
const stamp=s=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(v=>String(v).padStart(2,'0')).join(':');
function notice(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('toast').classList.remove('show'),3800);}
function status(t){$('modelStatus').textContent=t;}
function save(){const data={theme:document.body.dataset.theme};for(const k of keys)data[k]=$(k).type==='checkbox'?on(k):$(k).value;try{localStorage.setItem('apparan-settings-v1',JSON.stringify(data));}catch(e){}}
function restore(){try{const data=JSON.parse(localStorage.getItem('apparan-settings-v1')||'{}');for(const k of keys){const v=data[k],el=$(k);if(v===undefined)continue;if(el.type==='checkbox')el.checked=!!v;else if(el.type==='range'&&Number(v)>=Number(el.min)&&Number(v)<=Number(el.max))el.value=v;else if(el.tagName==='SELECT'&&Array.from(el.options).some(o=>o.value===String(v)))el.value=v;}if(data.theme==='dark')document.body.dataset.theme='dark';}catch(e){}}
function refresh(){for(const [k,unit] of Object.entries({restInterval:'분',restTarget:'분',absenceAfter:'초',alarmAfter:'초',laptopVolume:'%',arduinoVolume:'%',earThreshold:''}))$(k+'Out').textContent=$(k).value+unit;
document.querySelectorAll('.theme-btn').forEach(x=>x.classList.toggle('active',x.dataset.target===document.body.dataset.theme));
$('laptopFileGroup').hidden=$('laptopAudioMode').value!=='file';
$('arduinoToneGroup').hidden=$('arduinoMode').value==='dfplayer';$('arduinoFileGroup').hidden=$('arduinoMode').value!=='dfplayer';
$('laptopTone').disabled=!on('laptopEnabled')||$('laptopAudioMode').value==='file';
for(const k of ['laptopAudioMode','laptopPattern','laptopVolume','laptopFile'])$(k).disabled=!on('laptopEnabled');
for(const k of ['arduinoMode','arduinoTone','arduinoPattern','arduinoVolume','arduinoFile'])$(k).disabled=!on('arduinoEnabled');
updateGhost(st.alarm);
}
let ghostPhotoUrl=null;
function updateGhost(active){
  const mode=$('ghostMode').value;
  const show=mode==='always'||(mode==='alarm'&&active);
  const display=$('ghostDisplay');
  const fullScreen=show&&active;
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
const canvas=$('cameraCanvas');if(!v.videoWidth)return;canvas.width=v.videoWidth;canvas.height=v.videoHeight;const ctx=canvas.getContext('2d');if(pts&&on('showLandmarks')){ctx.fillStyle='#6bdff6';for(const i of LE.concat(RE)){ctx.beginPath();ctx.arc(pts[i].x*canvas.width,pts[i].y*canvas.height,3,0,7);ctx.fill();}}}
async function model(){if(mesh)return;if(typeof FaceMesh==='undefined')throw Error('MediaPipe 불러오기 실패. 인터넷을 확인해.');mesh=new FaceMesh({locateFile:f=>'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4/'+f});mesh.setOptions({maxNumFaces:1,refineLandmarks:true,minDetectionConfidence:.5,minTrackingConfidence:.5});mesh.onResults(received);}
async function cameraLoop(){while(st.running){if(!busy&&$('cameraVideo').readyState>=2){busy=true;try{await mesh.send({image:$('cameraVideo')});status('AI 분석 중');}catch(e){notice('AI 분석 오류: '+e.message);stopCamera();}finally{busy=false;}}await new Promise(ok=>requestAnimationFrame(ok));}}
async function startCamera(){if(st.running)return;if(!navigator.mediaDevices?.getUserMedia||!isSecureContext){notice('HTTPS 접속에서 카메라를 사용할 수 있어.');return;}$('startCamera').disabled=true;try{await activateSound();await model();camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:960}},audio:false});const video=$('cameraVideo');video.srcObject=camera;await video.play();video.style.display='block';$('videoPlaceholder').hidden=true;$('videoNote').textContent='분석 중';$('stopCamera').disabled=false;st.running=true;st.prev=performance.now();st.frameAt=st.prev;status('AI 분석 중');cameraLoop();}catch(e){notice('카메라 오류: '+e.message);status('카메라 대기');$('startCamera').disabled=false;}}
function stopCamera(){st.running=false;st.found=false;st.closed=false;st.absentStart=0;st.closedStart=0;st.alarm=false;st.testUntil=0;updateGhost(false);if(camera)camera.getTracks().forEach(t=>t.stop());camera=null;const v=$('cameraVideo');v.pause();v.srcObject=null;v.style.display='none';$('videoPlaceholder').hidden=false;$('videoNote').textContent='카메라 꺼짐';$('startCamera').disabled=false;$('stopCamera').disabled=true;stopSound();send('0\n',true);status('AI 준비 완료');}
async function activateSound(){if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(C)ac=new C();}if(ac?.state==='suspended')await ac.resume();}
function stopTone(){if(!osc)return;try{osc.stop();osc.disconnect();gain.disconnect();}catch(e){}osc=null;gain=null;}
function stopSound(){stopTone();if(audioFile){audioFile.pause();audioFile.currentTime=0;}}
function pulse(p,ms){if(p===0)return ms%1100<170||(ms%1100>=340&&ms%1100<510);if(p===1)return ms%700<360;if(p===2)return ms%1400<960;return true;}
function sound(active,now){if(!active||!on('laptopEnabled')||n('laptopVolume')===0){stopSound();return;}const phase=now-st.toneStart,p=n('laptopPattern');if($('laptopAudioMode').value==='file'&&audioFile){stopTone();audioFile.volume=n('laptopVolume')/100;const delay=[550,750,1800,1050][p];if(phase-st.lastFile>delay&&(audioFile.paused||audioFile.ended)){st.lastFile=phase;audioFile.currentTime=0;audioFile.play().catch(()=>{});}return;}if(audioFile)audioFile.pause();if(!pulse(p,phase)||!ac||ac.state!=='running'){stopTone();return;}if(!osc){osc=ac.createOscillator();gain=ac.createGain();osc.connect(gain);gain.connect(ac.destination);osc.start();}const hz=[1050,600,1650,(Math.floor(phase/250)%2?1500:840)][n('laptopTone')];osc.frequency.setTargetAtTime(hz,ac.currentTime,.02);gain.gain.setTargetAtTime(Math.min(.12,.11*n('laptopVolume')/100),ac.currentTime,.02);}
function packet(active){if(!active||!on('arduinoEnabled'))return '0\n';return $('arduinoMode').value==='dfplayer'?'V,'+n('arduinoPattern')+','+n('arduinoVolume')+'\n':'S,'+n('arduinoTone')+','+n('arduinoPattern')+','+n('arduinoVolume')+'\n';}
function send(msg,force=false){if(!connected||!port?.writable)return;const now=performance.now();if(!force&&msg===lastPacket&&now-lastPacketAt<400)return;lastPacket=msg;lastPacketAt=now;serialQueue=serialQueue.catch(()=>{}).then(async()=>{if(!connected||!port?.writable)return;const writer=port.writable.getWriter();try{await writer.write(new TextEncoder().encode(msg));}finally{writer.releaseLock();}}).catch(()=>{notice('아두이노 통신이 끊겼어. USB를 확인해.');setConnected(false);});}
function setConnected(v){connected=v;$('serialLight').classList.toggle('active',v);$('serialStatus').textContent=v?'아두이노 연결됨':'연결 안 됨';$('connectSerial').textContent=v?'USB 아두이노 연결 해제':'USB 아두이노 연결';}
async function connectSerial(){if(connected){send('0\n',true);await serialQueue.catch(()=>{});setConnected(false);try{await port.close();}catch(e){}port=null;return;}if(!navigator.serial||!isSecureContext){notice('Chrome·Edge HTTPS에서 USB 연결이 가능해.');return;}try{port=await navigator.serial.requestPort();await port.open({baudRate:9600});setConnected(true);notice('아두이노 연결됨');setTimeout(()=>send('0\n',true),1800);}catch(e){if(e.name!=='NotFoundError')notice('USB 연결 실패: '+e.message);setConnected(false);}}
function tick(){const now=performance.now(),dt=st.prev?Math.max(0,Math.min(.5,(now-st.prev)/1000)):0;st.prev=now;const face=st.running&&st.found&&now-st.frameAt<1300;let secs=0,absent=0;
if(st.running&&face){if(st.absentStart){if(now-st.absentStart>=n('absenceAfter')*1000+n('restTarget')*60000){st.session=0;st.rest=false;st.alarms=[];}st.absentStart=0;}st.focus+=dt;st.session+=dt;if(st.closed){if(!st.closedStart)st.closedStart=now;secs=(now-st.closedStart)/1000;}else st.closedStart=0;if(now-st.lastSample>250){st.samples.push([now,st.closed]);st.lastSample=now;}}
else{st.closedStart=0;if(st.running){if(!st.absentStart)st.absentStart=now;absent=(now-st.absentStart)/1000;if(absent<n('absenceAfter')){st.focus+=dt;st.session+=dt;}}}
st.samples=st.samples.filter(s=>now-s[0]<60000);st.alarms=st.alarms.filter(t=>now-t<600000);const proportion=st.samples.length?st.samples.filter(x=>x[1]).length/st.samples.length:0;
const detected=face&&secs>=n('alarmAfter');if(detected&&!st.priorAlarm)st.alarms.push(now);st.priorAlarm=detected;
if(!st.rest&&st.running){if(st.session>=n('restInterval')*60){st.rest=true;st.restText='공부 시간이 길어졌어. 쉬어 가자.';}else if(st.alarms.length>=2){st.rest=true;st.restText='눈 감김 경고가 반복됐어. 휴식을 권장해.';}else if(st.session>=30&&st.samples.length>=30&&proportion>=.22){st.rest=true;st.restText='눈 감김 비율이 높아. 휴식을 권장해.';}}
const active=(on('alarmEnabled')&&detected)||st.testUntil>now;if(active&&!st.alarm){st.toneStart=now;st.lastFile=-1;}st.alarm=active;sound(active,now);send(packet(active));updateGhost(active);
$('focusTotal').textContent=stamp(st.focus);$('focusSession').textContent=stamp(st.session);$('closedRatio').textContent=Math.round(proportion*100)+'%';$('alarmCount').textContent=st.alarms.length+'회';$('closedFor').textContent=secs.toFixed(1)+'초';$('absentFor').textContent=absent.toFixed(1)+'초';$('earValue').textContent=face?st.ear.toFixed(3):'—';
const pill=$('eyeState');pill.className='state-pill';pill.textContent=!st.running?'대기 중':!face?'얼굴 미인식':detected?'경고':st.closed?'눈 감김':'눈 뜸';pill.classList.add(!st.running?'idle':!face||st.closed?'warn':detected?'alarm':'good');
const light=$('statusLight');light.className='status-dot';$('studyState').textContent=!st.running?'분석 준비 중':!face&&absent>=n('absenceAfter')?'자리 이탈 · 타이머 정지':active?'눈 감김 경고':!face?'얼굴 인식 대기':'공부 시간 측정 중';$('statusDescription').textContent=!st.running?'카메라를 켜면 기록해.':active?'눈을 뜨면 경고음이 멈춰.':!face?'얼굴이 보이면 기록을 계속해.':'공부 시간을 기록 중이야.';$('focusDesc').textContent=face?'집중 시간 측정 중':'얼굴 인식 대기';if(active)light.classList.add('danger');else if(face)light.classList.add('active');
$('restCard').classList.toggle('alert',st.rest);$('restTitle').textContent=st.rest?'휴식할 시간이야.':'집중 시간을 기록 중이야.';$('restReason').textContent=st.rest?st.restText:'휴식 시점이나 반복 경고를 감지해.';$('restProgress').style.width=Math.min(100,st.session/(n('restInterval')*60)*100)+'%';$('restProgressText').textContent=st.rest?'권장 휴식 '+n('restTarget')+'분':'다음 추천까지 '+Math.max(0,Math.ceil((n('restInterval')*60-st.session)/60))+'분';
}
restore();refresh();keys.forEach(k=>$(k).addEventListener($(k).type==='range'?'input':'change',()=>{refresh();save();send(packet(st.alarm),true);}));
document.querySelectorAll('.theme-btn').forEach(b=>b.addEventListener('click',()=>{document.body.dataset.theme=b.dataset.target;refresh();save();}));
$('ghostFile').addEventListener('change',e=>setGhostPhoto(e.target.files?.[0]));
$('ghostReset').addEventListener('click',resetGhostPhoto);
$('startCamera').addEventListener('click',startCamera);$('stopCamera').addEventListener('click',stopCamera);$('connectSerial').addEventListener('click',connectSerial);

let audioPreview=null;
function setLaptopVoice(f){
  if(!f)return;
  if(f.size>10*1024*1024||!/\.(mp3|wav)$/i.test(f.name)){notice('10MB 이하 MP3·WAV만 가능해.');return;}
  if(audioPreview){audioPreview.pause();audioPreview=null;}
  if(audioFile){audioFile.pause();audioFile.currentTime=0;}
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  audioUrl=URL.createObjectURL(f);
  audioFile=new Audio(audioUrl);
  audioFile.preload='auto';
  $('laptopEnabled').checked=true;
  $('laptopAudioMode').value='file';
  $('laptopFileInfo').textContent='선택된 음성: '+f.name;
  $('quickLaptopInfo').textContent='선택된 음성: '+f.name+' · 노트북 경고음으로 적용됨';
  refresh();save();
  notice('노트북 경고 음성이 변경됐어.');
}
$('laptopFile').addEventListener('change',e=>setLaptopVoice(e.target.files?.[0]));
$('quickLaptopFile').addEventListener('change',e=>setLaptopVoice(e.target.files?.[0]));
$('previewVoice').addEventListener('click',async()=>{
  if(!audioUrl){notice('먼저 노트북 MP3·WAV 파일을 선택해.');return;}
  try{
    await activateSound();
    if(audioPreview)audioPreview.pause();
    audioPreview=new Audio(audioUrl);
    audioPreview.volume=n('laptopVolume')/100;
    await audioPreview.play();
  }catch(e){notice('미리 듣기 실패: 브라우저 소리 권한을 확인해.');}
});
function saveArduinoMp3(f){
  if(!f){notice('먼저 아두이노 MP3 파일을 선택해.');return;}
  if(!/\.mp3$/i.test(f.name)||f.size>10*1024*1024){notice('10MB 이하 MP3만 가능해.');return;}
  const url=URL.createObjectURL(f),a=document.createElement('a');
  a.href=url;a.download='0001.mp3';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  notice('DFPlayer용으로 저장했어. microSD /mp3/에 넣어줘.');
}
$('arduinoFile').addEventListener('change',e=>{$('saveArduinoFile').disabled=!e.target.files?.length;});
$('quickArduinoFile').addEventListener('change',e=>{$('quickArduinoSave').disabled=!e.target.files?.length;});
$('saveArduinoFile').addEventListener('click',()=>saveArduinoMp3($('arduinoFile').files?.[0]));
$('quickArduinoSave').addEventListener('click',()=>saveArduinoMp3($('quickArduinoFile').files?.[0]));
$('testAlarm').addEventListener('click',async()=>{await activateSound();st.testUntil=performance.now()+3000;st.toneStart=performance.now();st.lastFile=-1;notice('3초간 경고를 시험해.');});
window.addEventListener('beforeunload',()=>{stopSound();send('0\n',true);if(ghostPhotoUrl)URL.revokeObjectURL(ghostPhotoUrl);});
setInterval(tick,100);status('AI 준비 완료');
