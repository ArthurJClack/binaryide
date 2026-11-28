/* LC-3 core: parsing, field layouts, decoding. No DOM, so it runs in node tests too. */
const OPS=['BR','ADD','LD','ST','JSR','AND','LDR','STR','RTI','NOT','LDI','STI','JMP','RESERVED','LEA','TRAP'];
const TRAPS={0x20:'GETC',0x21:'OUT',0x22:'PUTS',0x23:'IN',0x24:'PUTSP',0x25:'HALT'};
const hex=(v,w=4)=>'x'+(v&0xFFFF).toString(16).toUpperCase().padStart(w,'0');
const sext=(v,n)=>(v&(1<<(n-1)))?v-(1<<n):v;
const F=(n,len,k,must)=>({n,len,k,must});

function layout(b){
  const o=F('opcode',4,'op');
  if(b.length<4) return [o];
  const DR=F('DR',3,'reg'),SR=F('SR',3,'reg'),BR_=F('BaseR',3,'reg'),P9=F('PCoffset9',9,'pc'),M=F('mode',1,'flag');
  switch(parseInt(b.slice(0,4),2)){
    case 1: case 5:
      if(b.length<=10) return [o,DR,F('SR1',3,'reg'),M,F('SR2 / imm5',5,'unk')];
      return b[10]==='0'?[o,DR,F('SR1',3,'reg'),M,F('zero',2,'fix','00'),F('SR2',3,'reg')]:[o,DR,F('SR1',3,'reg'),M,F('imm5',5,'num')];
    case 0: return [o,F('nzp',3,'flag'),P9];
    case 12: return [o,F('zero',3,'fix','000'),BR_,F('zero',6,'fix','000000')];
    case 4:
      if(b.length<=4) return [o,M,F('PCoffset11 / BaseR',11,'unk')];
      return b[4]==='1'?[o,M,F('PCoffset11',11,'pc')]:[o,M,F('zero',2,'fix','00'),BR_,F('zero',6,'fix','000000')];
    case 2: case 10: case 14: return [o,DR,P9];
    case 3: case 11: return [o,SR,P9];
    case 6: return [o,DR,BR_,F('offset6',6,'num')];
    case 7: return [o,SR,BR_,F('offset6',6,'num')];
    case 9: return [o,DR,SR,F('ones',6,'fix','111111')];
    case 8: return [o,F('zero',12,'fix','000000000000')];
    case 15: return [o,F('zero',4,'fix','0000'),F('trapvect8',8,'num')];
    default: return [o,F('unused',12,'fix')];
  }
}
const ORIG_LAYOUT=[F('load address',16,'org')];

function parseLine(text){
  const ci=text.indexOf(';');
  const code=ci<0?text:text.slice(0,ci), comment=ci<0?'':text.slice(ci);
  if(!code.trim()) return {kind:'blank',code,comment};
  const m=code.match(/^\s*(?:0x|x)([0-9a-f]{1,4})\s*$/i);
  if(m){const v=parseInt(m[1],16);return {kind:'word',hex:true,code,comment,bits:v.toString(2).padStart(16,'0'),value:v,bad:0,complete:true};}
  let bits='',bad=0;
  for(const ch of code){ if(ch==='0'||ch==='1') bits+=ch; else if(!/\s/.test(ch)) bad++; }
  const complete=bits.length===16&&!bad;
  return {kind:'word',hex:false,code,comment,bits,bad,complete,value:complete?parseInt(bits,2):null};
}

function chr(v){ if(v===10) return " '\\n'"; if(v>=32&&v<127) return " '"+String.fromCharCode(v)+"'"; return ''; }

function decode(v,addr){
  const b=v.toString(2).padStart(16,'0'),op=v>>12,dr=(v>>9)&7,sr=(v>>6)&7;
  const tg=n=>addr==null?null:(addr+1+sext(v&((1<<n)-1),n))&0xFFFF;
  const T=t=>t==null?'PC'+(sext(v&0x1FF,9)>=0?'+':'')+'?':hex(t);
  const R=n=>'R'+n;
  let asm,desc,target=null,data=false;
  switch(op){
    case 0:{
      if(!dr){data=true;asm='.FILL '+hex(v)+chr(v);desc='Data word. As an instruction this is a BR with no condition bits, which never branches.';break;}
      target=tg(9);const cc=(dr&4?'n':'')+(dr&2?'z':'')+(dr&1?'p':'');
      const nm=[dr&4&&'negative',dr&2&&'zero',dr&1&&'positive'].filter(Boolean).join(' or ');
      asm='BR'+cc+' '+T(target);desc=dr===7?'Always branch to '+T(target)+'.':'If the last result was '+nm+', branch to '+T(target)+'.';break;}
    case 1: case 5:{
      const s=op===1?'+':'AND';
      if(v&0x20){const i=sext(v&0x1F,5);asm=OPS[op]+' '+R(dr)+', '+R(sr)+', #'+i;desc=R(dr)+' ← '+R(sr)+' '+s+' '+i+'. Sets N/Z/P.';}
      else{asm=OPS[op]+' '+R(dr)+', '+R(sr)+', '+R(v&7);desc=R(dr)+' ← '+R(sr)+' '+s+' '+R(v&7)+'. Sets N/Z/P.';}
      break;}
    case 2: target=tg(9);asm='LD '+R(dr)+', '+T(target);desc=R(dr)+' ← mem['+T(target)+']. Sets N/Z/P.';break;
    case 10: target=tg(9);asm='LDI '+R(dr)+', '+T(target);desc=R(dr)+' ← mem[mem['+T(target)+']]. Sets N/Z/P.';break;
    case 14: target=tg(9);asm='LEA '+R(dr)+', '+T(target);desc=R(dr)+' ← the address '+T(target)+'.';break;
    case 3: target=tg(9);asm='ST '+R(dr)+', '+T(target);desc='mem['+T(target)+'] ← '+R(dr)+'.';break;
    case 11: target=tg(9);asm='STI '+R(dr)+', '+T(target);desc='mem[mem['+T(target)+']] ← '+R(dr)+'.';break;
    case 6:{const o=sext(v&0x3F,6);asm='LDR '+R(dr)+', '+R(sr)+', #'+o;desc=R(dr)+' ← mem['+R(sr)+' + '+o+']. Sets N/Z/P.';break;}
    case 7:{const o=sext(v&0x3F,6);asm='STR '+R(dr)+', '+R(sr)+', #'+o;desc='mem['+R(sr)+' + '+o+'] ← '+R(dr)+'.';break;}
    case 9: asm='NOT '+R(dr)+', '+R(sr);desc=R(dr)+' ← bitwise NOT of '+R(sr)+'. Sets N/Z/P.';break;
    case 12: if(sr===7){asm='RET';desc='Return: PC ← R7.';}else{asm='JMP '+R(sr);desc='Jump: PC ← '+R(sr)+'.';}break;
    case 4: if(v&0x800){target=tg(11);asm='JSR '+T(target);desc='Call: R7 ← PC, then PC ← '+T(target)+'.';}
            else{asm='JSRR '+R(sr);desc='Call: R7 ← PC, then PC ← '+R(sr)+'.';}break;
    case 8: asm='RTI';desc='Return from interrupt. Pops PC and PSR off the supervisor stack.';break;
    case 15:{const t=v&0xFF,n=TRAPS[t];asm=n||('TRAP '+hex(t,2));desc='System call '+hex(t,2)+(n?' ('+n+')':'')+'. R7 ← PC, then PC ← mem['+hex(t)+'].';break;}
    default: asm='.FILL '+hex(v);desc='Opcode 1101 is reserved. Running it raises an illegal opcode exception.';
  }
  let warn=null,pos=0;
  if(op===13) warn='reserved opcode';
  else if(!data) for(const f of layout(b)){ if(f.must&&b.substr(pos,f.len)!==f.must){warn='bits '+(15-pos)+(f.len>1?'–'+(16-pos-f.len):'')+' should be '+f.must;break;} pos+=f.len; }
  return {asm,desc,target,warn,data};
}

function analyze(lines){
  let origin=null,seen=false,n=0,errs=0,warns=0;const entries=[];
  for(const text of lines){
    const e=parseLine(text);e.text=text;
    if(e.kind==='word'){
      if(!seen){seen=true;e.role='orig';if(e.complete)origin=e.value;}
      else{e.role='ins';e.addr=origin==null?null:(origin+n)&0xFFFF;n++;if(e.complete)e.d=decode(e.value,e.addr);}
      e.err=e.bad?'only 0 and 1 go here (or a hex word like x3000)':e.bits.length>16?e.bits.length+' bits, a word is 16':e.bits.length<16?e.bits.length+'/16 bits':null;
      if(e.err)errs++; if(e.d&&e.d.warn)warns++;
    }
    entries.push(e);
  }
  return {entries,origin,count:n,errs,warns};
}

function segment(bits,isOrig){
  if(isOrig) return bits.match(/.{1,4}/g).join(' ');
  const out=[];let pos=0;
  for(const f of layout(bits)){ if(pos>=bits.length)break; out.push(bits.substr(pos,f.len)); pos+=f.len; }
  return out.join(' ');
}
function formatLine(text,isOrig){
  const p=parseLine(text);
  if(p.kind!=='word'||p.hex||p.bad||p.bits.length>16||!p.bits.length) return text;
  return segment(p.bits,isOrig)+(p.comment?' '+p.comment:'');
}

if(typeof module!=='undefined') module.exports={OPS,TRAPS,hex,sext,layout,parseLine,decode,analyze,segment,formatLine,chr};
