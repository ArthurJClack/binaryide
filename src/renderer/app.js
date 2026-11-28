/* BinaryIDE renderer. window.api comes from preload.js. */
const $=id=>document.getElementById(id);
const ta=$('src'),ed=$('ed'),LH=24,HEAD=29;
const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
let A={entries:[],origin:null,count:0,errs:0,warns:0},busy=false,lastLine=-1;

const SAMPLE=`; prints "hi" five times, then halts
0011 0000 0000 0000
0101 010 010 1 00000   ; clear the counter
0001 010 010 1 00101
1110 000 000000100
1111 0000 00100010
0001 010 010 1 11111
0000 001 111111100     ; loop while counter > 0
1111 0000 00100101

; string data
0000 000 001101000
0000 000 001101001
0000 000 000001010
0000 000 000000000`;

function hlLine(e,isCur){
  let h='';
  if(e.kind==='word'){
    const code=e.code;
    if(e.hex) h=esc(code).replace(/\S+/,m=>'<span class="f k-hx">'+m+'</span>');
    else{
      const lay=e.role==='orig'?ORIG_LAYOUT:layout(e.bits);
      const ends=[];let acc=0;for(const f of lay){acc+=f.len;ends.push(acc);}
      let bi=0,open=null;
      const close=()=>{if(open!==null){h+='</span>';open=null;}};
      for(const ch of code){
        if(ch==='0'||ch==='1'){
          let fi=ends.findIndex(x=>bi<x);
          const key=bi>=16||fi<0?'bad':fi;
          if(key!==open){close();h+=key==='bad'?'<span class="bad">':'<span class="f k-'+lay[fi].k+'">';open=key;}
          h+=ch;bi++;
        }else if(/\s/.test(ch)){close();h+=ch;}
        else{close();h+='<span class="bad">'+esc(ch)+'</span>';}
      }
      close();
    }
  }else h=esc(e.code);
  if(e.comment) h+='<span class="cm">'+esc(e.comment)+'</span>';
  return '<div class="l'+(isCur?' cur':'')+'">'+h+'</div>';
}

function nextField(e){
  if(e.role==='orig') return 'load address';
  let pos=0;for(const f of layout(e.bits)){ if(e.bits.length<pos+f.len) return f.n; pos+=f.len; }
  return '';
}

function decLine(e){
  if(e.kind!=='word') return '';
  if(e.err){
    if(!e.bad&&e.bits.length<16) return '<span class="e">'+e.err+'</span> · next: '+esc(nextField(e));
    return '<span class="e">'+esc(e.err)+'</span>';
  }
  if(e.role==='orig') return '<span class="hx">'+hex(e.value)+'</span><span class="asm">.ORIG</span> program loads here';
  return '<span class="hx">'+hex(e.value)+'</span><span class="asm">'+esc(e.d.asm)+'</span>'+(e.d.warn?'<span class="w">! '+esc(e.d.warn)+'</span>':'');
}

function curLine(){ return ta.value.slice(0,ta.selectionStart).split('\n').length-1; }
function lineRange(i){
  const lines=ta.value.split('\n');let s=0;for(let k=0;k<i;k++)s+=lines[k].length+1;
  return {start:s,end:s+lines[i].length,text:lines[i],index:i};
}
function origIndex(){ return A.entries.findIndex(e=>e.kind==='word'); }

function update(){
  const lines=ta.value.split('\n');
  A=analyze(lines);
  renderRows();renderChips();
  markDirty();
  try{localStorage.setItem('binaryide.draft',ta.value);}catch(_){}
  ta.scrollLeft=0;ta.scrollTop=0;
}

function renderRows(){
  const ci=curLine(),cur=A.entries[ci];
  const tgt=cur&&cur.d&&cur.d.target!=null?cur.d.target:null;
  let g='',h='',d='';
  A.entries.forEach((e,i)=>{
    const c=i===ci?' cur':'';
    let lab='',gc=c;
    if(e.kind==='word'){
      lab=e.role==='orig'?'ORIG':(e.addr==null?'x????':hex(e.addr));
      if(e.err&&!(i===ci&&!e.bad&&e.bits.length<16))gc+=' e';
      if(tgt!=null&&e.role==='ins'&&e.addr===tgt)gc+=' tgt';
    }
    g+='<div class="'+gc.trim()+'" data-i="'+i+'">'+lab+'</div>';
    h+=hlLine(e,i===ci);
    d+='<div class="'+c.trim()+'">'+decLine(e)+'</div>';
  });
  $('gut').innerHTML=g;$('hl').innerHTML=h;$('dec').innerHTML=d;
  lastLine=ci;renderInspector(cur);
}

function renderChips(){
  const o=A.origin,n=A.count;
  let h='<span class="chip">origin <b>'+(o==null?'not set':hex(o))+'</b></span>';
  h+='<span class="chip"><b>'+n+'</b> word'+(n===1?'':'s')+'</span>';
  if(o!=null&&n) h+='<span class="chip"><b>'+hex(o)+'–'+hex(o+n-1)+'</b></span>';
  if(A.errs) h+='<button class="chip bad" id="goErr">'+A.errs+' line'+(A.errs===1?'':'s')+' to fix</button>';
  else if(A.warns) h+='<button class="chip warnc" id="goWarn">'+A.warns+' warning'+(A.warns===1?'':'s')+'</button>';
  else h+='<span class="chip ok">ready to copy</span>';
  $('chips').innerHTML=h;
  const b=$('goErr')||$('goWarn');
  if(b) b.onclick=()=>goto(A.entries.findIndex(e=>$('goErr')?e.err:(e.d&&e.d.warn)));
}

function fieldText(f,b,e){
  if(b.length<f.len) return b.length+'/'+f.len+' bits';
  const v=parseInt(b,2);
  switch(f.k){
    case 'op': return OPS[v];
    case 'reg': return 'R'+v;
    case 'org': return hex(v);
    case 'flag': if(f.n==='nzp') return ((v&4?'n':'')+(v&2?'z':'')+(v&1?'p':''))||'none';
                 return e.bits.startsWith('0100')?(v?'PC-relative':'register'):(v?'immediate':'register');
    case 'num': if(f.n==='trapvect8') return hex(v,2)+(TRAPS[v]?' '+TRAPS[v]:'');
                return '#'+sext(v,f.len);
    case 'pc': {const s=sext(v,f.len);return '#'+s+(e.addr!=null?' → '+hex(e.addr+1+s):'');}
    case 'fix': return f.must?(b===f.must?'ok':'should be '+f.must):'ignored';
    default: return '…';
  }
}

function renderInspector(e){
  const el=$('insp');
  if(!e||e.kind!=='word'){el.innerHTML='<p class="desc">'+(e&&e.comment?'Comment line. It takes no address and is dropped from the binary copy.':'Empty line. Type 16 bits, or click an opcode below.')+'</p>';return;}
  let h='';
  if(e.role==='orig') h+='<div class="ihead"><small>line 1 of the program</small>.ORIG '+(e.complete?hex(e.value):'…')+'</div>';
  else h+='<div class="ihead"><small>'+(e.addr==null?'x????':hex(e.addr))+'</small>'+(e.d?esc(e.d.asm):esc(OPS[parseInt(e.bits.slice(0,4).padEnd(4,'0'),2)]&&e.bits.length>=4?OPS[parseInt(e.bits.slice(0,4),2)]+' …':'…'))+'</div>';
  if(!e.bad&&e.bits.length<=16){
    const lay=e.role==='orig'?ORIG_LAYOUT:layout(e.bits);let pos=0;h+='<div class="bits">';
    for(const f of lay){
      const b=e.bits.substr(pos,f.len);let cells='';
      for(let i=0;i<f.len;i++) cells+=i<b.length?'<b>'+b[i]+'</b>':'<b class="x">·</b>';
      const hi=15-pos,lo=16-pos-f.len;
      h+='<div class="fg k-'+f.k+'"><div class="cells">'+cells+'</div><div class="fl"><em>'+esc(fieldText(f,b,e))+'</em><span>'+esc(f.n)+' ['+(hi===lo?hi:hi+':'+lo)+']</span></div></div>';
      pos+=f.len;
    }
    h+='</div>';
  }
  if(e.err) h+='<p class="note e">'+esc(e.err)+(e.bits.length<16&&!e.bad?'. Keep typing: '+esc(nextField(e))+' comes next.':'.')+'</p>';
  else if(e.role==='orig') h+='<p class="desc">The first word is the address the program loads at. The next line lands at <code>'+hex(e.value)+'</code>.</p>';
  else{
    h+='<p class="desc">'+esc(e.d.desc)+'</p>';
    if(e.d.warn) h+='<p class="note">Heads up: '+esc(e.d.warn)+'. The simulator may still run it, but it is not a legal encoding.</p>';
    if(e.d.target!=null){
      const inFile=A.origin!=null&&((e.d.target-A.origin)&0xFFFF)<A.count;
      h+='<p class="hint mt0">'+(inFile?'Target '+hex(e.d.target)+' is marked in the address column.':'Target '+hex(e.d.target)+' is outside this file.')+'</p>';
    }
  }
  if(e.complete){
    const v=e.value;
    h+='<dl class="vals"><dt>hex</dt><dd>'+hex(v)+'</dd><dt>unsigned</dt><dd>'+v+'</dd><dt>signed</dt><dd>'+sext(v,16)+'</dd>'+(chr(v&0xFF)&&v<256?'<dt>char</dt><dd>'+esc(chr(v).trim())+'</dd>':'')+'</dl>';
  }
  el.innerHTML=h;
}

function replaceRange(s,e,text){
  ta.focus();ta.setSelectionRange(s,e);
  let ok=false;try{ok=document.execCommand('insertText',false,text);}catch(_){}
  if(!ok) ta.setRangeText(text,s,e,'end');
}
function goto(i){ if(i<0)return; const r=lineRange(i);ta.focus();ta.setSelectionRange(r.end,r.end);onCursor(true); }
function reveal(){
  const top=HEAD+6+curLine()*LH;
  if(top-HEAD<ed.scrollTop) ed.scrollTop=top-HEAD-LH;
  else if(top+LH>ed.scrollTop+ed.clientHeight) ed.scrollTop=top+2*LH-ed.clientHeight;
}
function onCursor(force){ if(force||curLine()!==lastLine){renderRows();reveal();} }

ta.addEventListener('input',e=>{
  if(busy) return;
  if($('auto').checked&&e.inputType==='insertText'&&(e.data==='0'||e.data==='1')&&ta.selectionStart===ta.selectionEnd){
    const r=lineRange(curLine());
    if(ta.selectionStart===r.end&&r.text.indexOf(';')<0){
      const pre=analyze(ta.value.split('\n')).entries.findIndex(x=>x.kind==='word');
      const f=formatLine(r.text,pre===r.index);
      if(f!==r.text){busy=true;replaceRange(r.start,r.end,f);busy=false;}
    }
  }
  update();reveal();
});
document.addEventListener('selectionchange',()=>{ if(document.activeElement===ta) onCursor(false); });
ed.addEventListener('mousedown',e=>{
  const g=e.target.closest('#gut div');
  if(g){e.preventDefault();goto(+g.dataset.i);}
  else if(e.target!==ta){e.preventDefault();ta.focus();}
});

function segAll(){
  const oi=origIndex();
  const out=ta.value.split('\n').map((t,i)=>formatLine(t,i===oi)).join('\n');
  if(out!==ta.value){busy=true;replaceRange(0,ta.value.length,out);busy=false;update();}
  toast('Segmented every line.','good');
}
$('segAll').onclick=segAll;
$('auto').onchange=()=>{try{localStorage.setItem('binaryide.auto',$('auto').checked?'1':'0');}catch(_){}};

let tt;
function toast(msg,cls){const t=$('toast');t.textContent=msg;t.className=cls||'';clearTimeout(tt);tt=setTimeout(()=>{t.textContent='';},4000);}

function exportText(kind){
  const words=A.entries.filter(e=>e.kind==='word');
  if(!words.length){toast('Nothing to copy yet.','bad');return null;}
  if(A.errs){toast(A.errs+' line'+(A.errs===1?' is':'s are')+' not a full 16-bit word. Fix '+(A.errs===1?'it':'them')+' first.','bad');goto(A.entries.findIndex(e=>e.err));return null;}
  if(kind==='bin') return words.map(e=>e.bits).join('\n')+'\n';
  if(kind==='hex') return words.map(e=>e.value.toString(16).toUpperCase().padStart(4,'0')).join('\n')+'\n';
  return A.entries.map(e=>{
    if(e.kind!=='word') return e.text.trim();
    const isO=e.role==='orig';
    return segment(e.bits,isO).padEnd(22)+' ; '+(isO?'.ORIG '+hex(e.value):hex(e.addr)+'  '+e.d.asm)+(e.comment?'  '+e.comment:'');
  }).join('\n')+'\n';
}
function copy(kind,label){
  const t=exportText(kind);if(t==null)return;
  const n=A.count+1,done=()=>toast('Copied '+n+' lines as '+label+'.','good');
  const fall=()=>{$('fbt').value=t;$('fb').classList.add('on');$('fbt').focus();$('fbt').select();};
  try{api.copy(t);done();}catch(_){fall();}
}
$('cBin').onclick=()=>copy('bin','binary');
$('cAnn').onclick=()=>copy('ann','commented binary');
$('cHex').onclick=()=>copy('hex','hex');
$('fbx').onclick=()=>$('fb').classList.remove('on');

const REF=[
 ['0001','ADD','DR SR1 0 00 SR2','0001 000 000 0 00 000'],
 ['0001','ADD','DR SR1 1 imm5','0001 000 000 1 00000'],
 ['0101','AND','DR SR1 0 00 SR2','0101 000 000 0 00 000'],
 ['0101','AND','DR SR1 1 imm5','0101 000 000 1 00000'],
 ['1001','NOT','DR SR 111111','1001 000 000 111111'],
 ['0000','BR','n z p PCoffset9','0000 111 000000000'],
 ['1100','JMP','000 BaseR 000000','1100 000 000 000000'],
 ['1100','RET','000 111 000000','1100 000 111 000000'],
 ['0100','JSR','1 PCoffset11','0100 1 00000000000'],
 ['0100','JSRR','0 00 BaseR 000000','0100 0 00 000 000000'],
 ['0010','LD','DR PCoffset9','0010 000 000000000'],
 ['1010','LDI','DR PCoffset9','1010 000 000000000'],
 ['0110','LDR','DR BaseR offset6','0110 000 000 000000'],
 ['1110','LEA','DR PCoffset9','1110 000 000000000'],
 ['0011','ST','SR PCoffset9','0011 000 000000000'],
 ['1011','STI','SR PCoffset9','1011 000 000000000'],
 ['0111','STR','SR BaseR offset6','0111 000 000 000000'],
 ['1111','TRAP','0000 trapvect8','1111 0000 00000000'],
 ['1111','HALT','0000 00100101','1111 0000 00100101'],
 ['1000','RTI','000000000000','1000 000000000000']
];
$('ref').innerHTML=REF.map((r,i)=>'<button data-i="'+i+'" title="Insert '+r[3]+'"><span class="o">'+r[0]+'</span><span>'+r[1]+'</span><span class="fm">'+r[2]+'</span></button>').join('');
$('ref').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const t=REF[+b.dataset.i][3],r=lineRange(curLine());
  busy=true;
  if(!r.text.trim()) replaceRange(r.start,r.end,t); else replaceRange(r.end,r.end,'\n'+t);
  busy=false;update();reveal();
};

/* ---------- files ---------- */
let filePath=null,savedText='';
const base=p=>p?p.split(/[\\/]/).pop():'untitled.bin';
function markDirty(){
  const d=ta.value!==savedText;
  $('doc').classList.toggle('dirty',d);
  $('docName').textContent=base(filePath);
  document.title=(d?'• ':'')+base(filePath)+' — BinaryIDE';
  api.setDirty(d);
}
function setDoc(text,path){
  filePath=path;savedText=text;
  busy=true;ta.value=text;busy=false;
  ta.focus();ta.setSelectionRange(0,0);ed.scrollTop=0;
  update();
  if(path) try{localStorage.setItem('binaryide.last',path);}catch(_){}
}
async function okToDiscard(){
  if(ta.value===savedText) return true;
  const c=await api.confirmDiscard(base(filePath));
  if(c==='save') return await save();
  return c==='discard';
}
async function newFile(){ if(await okToDiscard()) setDoc(NEW_DOC,null); }
async function openFile(path){
  if(!(await okToDiscard())) return;
  const r=await api.open(path||null);
  if(!r) return;
  if(r.error){toast(r.error,'bad');return;}
  setDoc(r.text.replace(/\r\n/g,'\n'),r.path);
  toast('Opened '+base(r.path)+'.','good');
}
async function save(as){
  const r=await api.save({path:as?null:filePath,text:ta.value,name:base(filePath)});
  if(!r) return false;
  if(r.error){toast(r.error,'bad');return false;}
  filePath=r.path;savedText=ta.value;markDirty();
  try{localStorage.setItem('binaryide.last',r.path);}catch(_){}
  toast('Saved '+base(r.path)+'.','good');
  return true;
}
async function exportBin(){
  const t=exportText('bin');if(t==null) return;
  const stem=base(filePath).replace(/\.[^.]+$/,'');
  const r=await api.exportBin({text:t,name:stem+'_lc3tools.bin',near:filePath});
  if(!r) return;
  if(r.error){toast(r.error,'bad');return;}
  toast('Exported '+(A.count+1)+' lines to '+base(r.path)+'. Open it in LC3Tools and hit Build.','good');
}
$('bOpen').onclick=()=>openFile();
$('bSave').onclick=()=>save(false);
$('bExport').onclick=exportBin;

api.onMenu(async(cmd,arg)=>{
  switch(cmd){
    case 'new': newFile();break;
    case 'open': openFile(arg);break;
    case 'save': save(false);break;
    case 'save-as': save(true);break;
    case 'export': exportBin();break;
    case 'copy-bin': copy('bin','binary');break;
    case 'copy-ann': copy('ann','commented binary');break;
    case 'copy-hex': copy('hex','hex');break;
    case 'segment': segAll();break;
    case 'sample': if(await okToDiscard()) setDoc(SAMPLE,null);break;
    case 'save-then-close': if(await save(false)) api.closeNow();break;
  }
});

/* drag a file onto the window to open it */
document.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('drop');});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drop');});
document.addEventListener('drop',e=>{
  e.preventDefault();document.body.classList.remove('drop');
  const f=e.dataTransfer.files[0];if(f) openFile(api.pathForFile(f));
});

/* ---------- updates ---------- */
api.onUpdate(u=>{
  if(u.state==='downloaded'){
    $('updMsg').textContent='BinaryIDE '+u.version+' is downloaded.';
    $('upd').classList.add('on');
  }
});
$('updGo').onclick=async()=>{ if(await okToDiscard()) api.installUpdate(); };
$('updLater').onclick=()=>$('upd').classList.remove('on');

/* ---------- start ---------- */
const NEW_DOC='0011 0000 0000 0000   ; .ORIG x3000\n';
try{if(localStorage.getItem('binaryide.auto')==='0')$('auto').checked=false;}catch(_){}
(async()=>{
  const start=await api.startupFile();
  if(start){ setDoc('',null); savedText=ta.value; await openFile(start); return; }
  let last=null;try{last=localStorage.getItem('binaryide.last');}catch(_){}
  if(last){
    const r=await api.open(last);
    if(r&&!r.error){setDoc(r.text.replace(/\r\n/g,'\n'),r.path);return;}
  }
  setDoc(SAMPLE,null);
})();
