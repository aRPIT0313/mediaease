export const MAX_FILE_BYTES = 250 * 1024 * 1024;
export function formatTime(seconds:number){if(!Number.isFinite(seconds))return '—';const m=Math.floor(seconds/60),s=Math.floor(seconds%60),ms=Math.floor((seconds%1)*10);return `${m}:${String(s).padStart(2,'0')}.${ms}`;}
export function downloadBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function audioBufferToWav(buffer:AudioBuffer):Blob{const channels=buffer.numberOfChannels,sampleRate=buffer.sampleRate,frames=buffer.length,bytes=44+frames*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab);const write=(o:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};write(0,'RIFF');v.setUint32(4,bytes-8,true);write(8,'WAVE');write(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);write(36,'data');v.setUint32(40,bytes-44,true);let offset=44;for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){const x=Math.max(-1,Math.min(1,buffer.getChannelData(c)[i]));v.setInt16(offset,x<0?x*0x8000:x*0x7fff,true);offset+=2;}return new Blob([ab],{type:'audio/wav'});}
export async function readWavMetadata(file: Blob): Promise<{ sampleRate: number; channels: number } | null> {
  const bytes = await file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer();
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes);
  const readTag = (offset: number) => String.fromCharCode(
    view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3),
  );
  if (readTag(0) !== 'RIFF' || readTag(8) !== 'WAVE') return null;
  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const tag = readTag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (tag === 'fmt ' && size >= 16 && body + 16 <= view.byteLength) {
      const channels = view.getUint16(body + 2, true);
      const sampleRate = view.getUint32(body + 4, true);
      return channels > 0 && sampleRate > 0 ? { sampleRate, channels } : null;
    }
    if (size > view.byteLength - body) break;
    offset = body + size + (size % 2);
  }
  return null;
}

export async function decodeAudio(file:File):Promise<AudioBuffer>{const Ctx=window.AudioContext||((window as any).webkitAudioContext as typeof AudioContext);if(!Ctx)throw new Error('Web Audio API is not available in this browser.');const ctx=new Ctx();try{return await ctx.decodeAudioData(await file.arrayBuffer());}finally{await ctx.close();}}
export function sliceAudio(source:AudioBuffer,start:number,end:number,speed=1,gain=1,fadeIn=0,fadeOut=0):AudioBuffer{const rate=source.sampleRate,from=Math.max(0,Math.floor(start*rate)),to=Math.min(source.length,Math.floor(end*rate));if(to<=from)throw new Error('End time must be after start time.');const length=Math.max(1,Math.floor((to-from)/speed)),out=new AudioBuffer({length,numberOfChannels:source.numberOfChannels,sampleRate:rate});for(let c=0;c<source.numberOfChannels;c++){const input=source.getChannelData(c),data=out.getChannelData(c);for(let i=0;i<length;i++){const pos=from+i*speed,lo=Math.floor(pos),hi=Math.min(to-1,lo+1),frac=pos-lo;let sample=(input[lo]||0)*(1-frac)+(input[hi]||0)*frac;const t=i/rate;let env=1;if(fadeIn>0&&t<fadeIn)env=Math.min(env,t/fadeIn);const remain=(length-1-i)/rate;if(fadeOut>0&&remain<fadeOut)env=Math.min(env,Math.max(0,remain/fadeOut));data[i]=sample*gain*env;}}return out;}
