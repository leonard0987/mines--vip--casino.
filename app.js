let user=localStorage.getItem('minesGlobalUser')||'',playing=false,gems=0,soundOn=true,walletMode='DEPOSIT',currentCurr='USD';
const ctx=new(window.AudioContext||window.webkitAudioContext)();

function playSnd(t){
  if(!soundOn)return;
  try{
    if(ctx.state==='suspended')ctx.resume();
    const now=ctx.currentTime;
    if(t==='gem'){
      [880,1174,1760].forEach((f,i)=>{
        const o=ctx.createOscillator(),g=ctx.createGain();
        o.type='sine';o.frequency.setValueAtTime(f,now+i*0.04);
        g.gain.setValueAtTime(0.15,now+i*0.04);g.gain.exponentialRampToValueAtTime(0.001,now+i*0.04+0.25);
        o.connect(g);g.connect(ctx.destination);o.start(now+i*0.04);o.stop(now+i*0.04+0.25);
      });
    }else if(t==='bomb'){
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type='triangle';o.frequency.setValueAtTime(110,now);o.frequency.exponentialRampToValueAtTime(22,now+0.55);
      g.gain.setValueAtTime(0.45,now);g.gain.exponentialRampToValueAtTime(0.001,now+0.55);
      o.connect(g);g.connect(ctx.destination);o.start(now);o.stop(now+0.55);
    }else if(t==='win'){
      [523,659,784,1046].forEach((f,i)=>{
        const o=ctx.createOscillator(),g=ctx.createGain();
        o.type='sine';o.frequency.setValueAtTime(f,now+i*0.07);
        g.gain.setValueAtTime(0.2,now+i*0.07);g.gain.exponentialRampToValueAtTime(0.001,now+i*0.07+0.35);
        o.connect(g);g.connect(ctx.destination);o.start(now+i*0.07);o.stop(now+i*0.07+0.35);
      });
    }
  }catch(e){}
}

function toggleSound(){soundOn=!soundOn;document.getElementById('sndBtn').innerText=soundOn?'Sound: ON':'Sound: OFF';}

const gEl=document.getElementById('grid');
for(let i=0;i<25;i++){let d=document.createElement('div');d.className='tile';d.id='t-'+i;d.onclick=()=>hit(i);gEl.appendChild(d);}

function view(){
  document.getElementById('authBox').style.display=user?'none':'flex';
  document.getElementById('gameBox').style.display=user?'flex':'none';
  if(user){document.getElementById('uName').innerText=user;getBal();}
}

async function auth(type){
  const username=document.getElementById('userInp').value,password=document.getElementById('passInp').value,currency=document.getElementById('regCurr').value;
  const r=await fetch('/api/'+type,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password,currency})});
  const d=await r.json();if(d.message)alert(d.message);
  if(d.success){user=d.username;localStorage.setItem('minesGlobalUser',user);view();}
}

function out(){user='';localStorage.removeItem('minesGlobalUser');view();}

async function getBal(){
  const r=await fetch('/api/balance/'+user),d=await r.json();currentCurr=d.currency;
  document.getElementById('bal').innerText=Number(d.balance).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  document.getElementById('currLabel').innerText=currentCurr;document.getElementById('winCurr').innerText=currentCurr;
  document.getElementById('currSwitch').value=currentCurr;
  document.getElementById('bet').value=(currentCurr==='TZS'||currentCurr==='UGX')?1000:((currentCurr==='KES'||currentCurr==='NGN')?100:1);
}

async function changeCurrency(){
  const currency=document.getElementById('currSwitch').value;
  await fetch('/api/currency',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,currency})});
  getBal();
}

function openWallet(m){walletMode=m;document.getElementById('modalTitle').innerText=m+' ('+currentCurr+')';document.getElementById('walletModal').style.display='flex';}
function closeWallet(){document.getElementById('walletModal').style.display='none';}

async function submitWallet(){
  const method=document.getElementById('payMethod').value,phone=document.getElementById('payPhone').value,amount=document.getElementById('payAmount').value;
  if(!phone||!amount)return alert('Fill phone and amount!');
  const url=walletMode==='DEPOSIT'?'/api/deposit':'/api/withdraw';
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,amount,method,phone})});
  const d=await r.json();alert(d.message);if(d.success){closeWallet();getBal();}
}

async function start(){
  if(ctx.state==='suspended')ctx.resume();
  const betAmount=Number(document.getElementById('bet').value),minesCount=Number(document.getElementById('mines').value);
  const r=await fetch('/api/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,betAmount,minesCount})});
  const d=await r.json();if(d.error)return alert(d.error);
  playing=true;gems=0;
  document.getElementById('bal').innerText=Number(d.balance).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  document.getElementById('startBtn').style.display='none';document.getElementById('cashBtn').style.display='block';
  document.getElementById('win').innerText=betAmount.toFixed(2);document.getElementById('mult').innerText='1.00x';document.getElementById('gems').innerText='0';
  for(let i=0;i<25;i++){let t=document.getElementById('t-'+i);t.className='tile';t.innerText='';t.style.opacity='1';}
}

async function hit(index){
  if(!playing)return;
  const r=await fetch('/api/click',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user,index})});
  const d=await r.json();
  if(d.status==='BOOM'){playSnd('bomb');playing=false;showAll(d.grid);setTimeout(()=>alert('BOOM! Mine hit!'),100);reset();}
  else if(d.status==='SAFE'){
    playSnd('gem');gems++;let t=document.getElementById('t-'+index);t.classList.add('safe');t.innerText='💎';
    document.getElementById('win').innerText=Number(d.currentWin).toFixed(2);document.getElementById('mult').innerText=d.multiplier+'x';document.getElementById('gems').innerText=gems;
  }
}

async function cash(){
  if(!playing)return;
  const r=await fetch('/api/cashout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:user})});
  const d=await r.json();if(d.error)return alert(d.error);
  playSnd('win');playing=false;showAll(d.grid);
  document.getElementById('bal').innerText=Number(d.balance).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
  setTimeout(()=>alert('Won '+Number(d.winAmount).toFixed(2)+' '+currentCurr+'!'),100);reset();
}

function showAll(g){g.forEach((v,i)=>{let t=document.getElementById('t-'+i);if(v===1){t.classList.add('bomb');t.innerText='💣';}else if(!t.classList.contains('safe')){t.innerText='💎';t.style.opacity='0.4';}});}
function reset(){document.getElementById('startBtn').style.display='block';document.getElementById('cashBtn').style.display='none';}
view();
