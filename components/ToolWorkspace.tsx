'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, FileAudio, FileVideo, Loader2, RotateCcw, UploadCloud, Play, Pause, Scissors, ShieldCheck, AlertCircle } from 'lucide-react';
import type { Tool } from '@/lib/tools';
import { MAX_FILE_BYTES, audioBufferToWav, decodeAudio, downloadBlob, formatTime, readWavMetadata, sliceAudio } from '@/lib/media';

type CaptureStreamVideo = HTMLVideoElement & {
 captureStream?: () => MediaStream;
 mozCaptureStream?: () => MediaStream;
};

function getVideoCaptureStream(video: HTMLVideoElement): MediaStream {
 const element = video as CaptureStreamVideo;
 const capture = element.captureStream ?? element.mozCaptureStream;
 if (!capture) {
  throw new Error('This browser does not support video capture. Try a recent desktop version of Chrome or Edge.');
 }
 return capture.call(video);
}

type Props={tool:Tool};
export default function ToolWorkspace({tool}:Props){
 const [file,setFile]=useState<File|null>(null),[mergeFiles,setMergeFiles]=useState<File[]>([]),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[error,setError]=useState(''),[info,setInfo]=useState<Record<string,string>>({}),[start,setStart]=useState(0),[end,setEnd]=useState(0),[speed,setSpeed]=useState(1),[gain,setGain]=useState(1),[fadeIn,setFadeIn]=useState(0),[fadeOut,setFadeOut]=useState(0),[rotation,setRotation]=useState(0),[time,setTime]=useState(0),[playing,setPlaying]=useState(false);
 const audioRef=useRef<HTMLAudioElement>(null),videoRef=useRef<HTMLVideoElement>(null),canvasRef=useRef<HTMLCanvasElement>(null),cancelRef=useRef(false),activeCancelRef=useRef<(()=>void)|null>(null),workerRef=useRef<Worker|null>(null),ffmpegRef=useRef<any>(null);
 const isAudio=tool.category==='Audio';
 const cleanup=useCallback(()=>{if(url)URL.revokeObjectURL(url);setUrl('');if(workerRef.current){workerRef.current.terminate();workerRef.current=null;}if(ffmpegRef.current){void ffmpegRef.current.terminate();ffmpegRef.current=null;}},[url]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);workerRef.current?.terminate();if(ffmpegRef.current)void ffmpegRef.current.terminate();},[url]);
 const inspect=async(f:File)=>{setError('');setMergeFiles([f]);setInfo({});setFile(f);cleanup();if(f.size>MAX_FILE_BYTES){setFile(null);setError('This file is larger than the 250 MB safety limit. Try a smaller file.');return;}const u=URL.createObjectURL(f);setUrl(u);setStart(0);setEnd(0);setTime(0);if(isAudio){try{const b=await decodeAudio(f);const sourceMeta=await readWavMetadata(f);setEnd(b.duration);setInfo({Duration:formatTime(b.duration),'Sample rate':`${sourceMeta?.sampleRate??b.sampleRate} Hz`,Channels:String(sourceMeta?.channels??b.numberOfChannels),Encoding:f.type||'Unknown','File size':`${(f.size/1024/1024).toFixed(2)} MB`});}catch(e){setError(e instanceof Error?e.message:'Could not decode this audio file.');}}else{setInfo({'File size':`${(f.size/1024/1024).toFixed(2)} MB`,Type:f.type||'Unknown'});}};
 const reset=()=>{cancelRef.current=true;activeCancelRef.current?.();activeCancelRef.current=null;videoRef.current?.pause();setMergeFiles([]);setBusy(false);setProgress(0);setError('');setInfo({});setFile(null);cleanup();setStart(0);setEnd(0);setSpeed(1);setGain(1);setFadeIn(0);setFadeOut(0);setRotation(0);setTime(0);setPlaying(false);};
 const processAudio=async()=>{if(!file)return;cancelRef.current=false;setBusy(true);setProgress(8);setError('');try{const b=await decodeAudio(file);setProgress(40);const max=b.duration,from=Math.max(0,Math.min(start,max)),to=Math.max(0,Math.min(end||max,max));const slug=tool.slug;let out:AudioBuffer;if(slug==='audio-merger'){const chosen=mergeFiles.length?mergeFiles:[file];if(chosen.length<2)throw new Error('Choose at least two audio files to merge.');const decoded=await Promise.all(chosen.map(decodeAudio));const rate=decoded[0].sampleRate,channels=Math.max(...decoded.map(x=>x.numberOfChannels));const total=decoded.reduce((n,x)=>n+Math.ceil(x.duration*rate),0);out=new AudioBuffer({length:total,numberOfChannels:channels,sampleRate:rate});let cursor=0;for(const part of decoded){for(let c=0;c<channels;c++){const dest=out.getChannelData(c),src=part.getChannelData(Math.min(c,part.numberOfChannels-1));const count=Math.ceil(part.duration*rate);for(let i=0;i<count;i++){const pos=i*part.sampleRate/rate,lo=Math.floor(pos),hi=Math.min(src.length-1,lo+1),frac=pos-lo;dest[cursor+i]=(src[lo]||0)*(1-frac)+(src[hi]||0)*frac;}}cursor+=Math.ceil(part.duration*rate);}} else if(['audio-metadata-viewer','audio-duration-checker','audio-channel-information'].includes(slug)){const sourceMeta=await readWavMetadata(file);setInfo({Duration:formatTime(b.duration),'Sample rate':`${sourceMeta?.sampleRate??b.sampleRate} Hz`,Channels:String(sourceMeta?.channels??b.numberOfChannels),Length:`${b.length.toLocaleString()} samples`,Format:file.type||'Unknown'});setBusy(false);setProgress(100);return;}else{out=sliceAudio(b,from,to,slug==='audio-speed-changer'?speed:1,slug==='audio-volume-changer'?gain:1,slug==='audio-fade-in-out'?fadeIn:0,slug==='audio-fade-in-out'?fadeOut:0);}setProgress(85);if(cancelRef.current)throw new Error('Processing cancelled.');const blob=audioBufferToWav(out);downloadBlob(blob,`${file.name.replace(/\.[^.]+$/,'')}-mediaease.wav`);setProgress(100);}catch(e){setError(e instanceof Error?e.message:'Audio processing failed.');}finally{setBusy(false);}};
 const captureVideo=async()=>{
  const video=videoRef.current;
  if(!video||!file)return;
  setBusy(true);setError('');setProgress(0);cancelRef.current=false;
  let outputStream:MediaStream|undefined,sourceStream:MediaStream|undefined,recorder:MediaRecorder|undefined;
  let stopTimer:number|undefined,animationFrame=0,recordingStopped=false;
  const stopRecording=()=>{
   if(recordingStopped)return;
   recordingStopped=true;
   if(animationFrame)cancelAnimationFrame(animationFrame);
   video.pause();
   if(recorder&&(recorder.state==='recording'||recorder.state==='paused'))recorder.stop();
  };
  try{
   if(!('MediaRecorder'in window))throw new Error('This browser does not support video recording. Try a recent desktop version of Chrome or Edge.');
   const canvas=canvasRef.current||document.createElement('canvas');
   const w=video.videoWidth,h=video.videoHeight;
   if(!w||!h||!Number.isFinite(video.duration)||video.duration<=0)throw new Error('Video metadata is not ready or the duration is not supported.');
   const from=tool.slug==='video-trimmer'?Math.max(0,start):0;
   const to=tool.slug==='video-trimmer'&&end>from?Math.min(end,video.duration):video.duration;
   if(to<=from)throw new Error('End time must be after start time.');
   const swap=rotation%180!==0;canvas.width=swap?h:w;canvas.height=swap?w:h;
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas is unavailable.');
   outputStream=canvas.captureStream(25);sourceStream=getVideoCaptureStream(video);
   if(tool.slug!=='video-muter'&&tool.slug!=='video-rotator'&&tool.slug!=='video-audio-extractor')sourceStream.getAudioTracks().forEach(t=>outputStream!.addTrack(t));
   const mime=(tool.slug==='video-audio-extractor'?['audio/webm;codecs=opus','audio/webm']:['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']).find(x=>MediaRecorder.isTypeSupported(x));
   if(!mime)throw new Error('WebM recording is not supported by this browser.');
   const recordStream=tool.slug==='video-audio-extractor'?new MediaStream(sourceStream.getAudioTracks()):outputStream;
   if(tool.slug==='video-audio-extractor'&&recordStream.getAudioTracks().length===0)throw new Error('No capturable audio track was found in this video.');
   recorder=new MediaRecorder(recordStream,{mimeType:mime});
   const chunks:BlobPart[]=[];
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   const done=new Promise<Blob>((resolve,reject)=>{
    recorder!.onstop=()=>resolve(new Blob(chunks,{type:mime}));
    recorder!.onerror=()=>reject(new Error('Video recording failed.'));
   });
   activeCancelRef.current=()=>{cancelRef.current=true;stopRecording();};
   video.pause();video.playbackRate=tool.slug==='video-speed-changer'?speed:1;
   if(Math.abs(video.currentTime-from)>0.01){
    await new Promise<void>((resolve,reject)=>{
     const onSeeked=()=>{cleanupSeek();resolve();};
     const onError=()=>{cleanupSeek();reject(new Error('The video could not seek to the selected start time.'));};
     const timeout=window.setTimeout(()=>{cleanupSeek();reject(new Error('Seeking timed out. Try a browser-supported video format.'));},10000);
     const cleanupSeek=()=>{window.clearTimeout(timeout);video.removeEventListener('seeked',onSeeked);video.removeEventListener('error',onError);};
     video.addEventListener('seeked',onSeeked,{once:true});video.addEventListener('error',onError,{once:true});video.currentTime=from;
    });
   }
   if(cancelRef.current)throw new Error('Processing cancelled.');
   recorder.start(250);
   await video.play();
   setProgress(1);
   const draw=()=>{
    if(recordingStopped)return;
    if(cancelRef.current){stopRecording();return;}
    try{
     if(rotation){ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(video,-w/2,-h/2,w,h);ctx.restore();}
     else ctx.drawImage(video,0,0,w,h);
    }catch{stopRecording();return;}
    const ratio=Math.max(0,Math.min(1,(video.currentTime-from)/(to-from)));
    setProgress(Math.min(99,Math.max(1,Math.floor(ratio*100))));
    if(video.currentTime>=to-0.015||video.ended){stopRecording();return;}
    animationFrame=requestAnimationFrame(draw);
   };
   animationFrame=requestAnimationFrame(draw);
   stopTimer=window.setTimeout(stopRecording,Math.max(3000,((to-from)/Math.max(0.25,video.playbackRate))*1000+5000));
   const blob=await done;
   if(cancelRef.current)throw new Error('Processing cancelled.');
   if(!blob.size)throw new Error('No video data was recorded.');
   downloadBlob(blob,`${file.name.replace(/\.[^.]+$/,'')}-${tool.slug==='video-audio-extractor'?'audio':'mediaease'}.webm`);
   setProgress(100);
  }catch(e){
   if(recorder&&(recorder.state==='recording'||recorder.state==='paused')){try{recorder.stop();}catch{}}
   if(!cancelRef.current)setError(e instanceof Error?e.message:'Video processing failed.');
   else setError('Processing cancelled. No file was downloaded.');
  }finally{
   if(stopTimer!==undefined)window.clearTimeout(stopTimer);
   if(animationFrame)cancelAnimationFrame(animationFrame);
   activeCancelRef.current=null;
   outputStream?.getTracks().forEach(t=>t.stop());sourceStream?.getTracks().forEach(t=>t.stop());
   setBusy(false);
  }
 }
 const extractFrame=()=>{const v=videoRef.current,c=canvasRef.current;if(!v||!c)return;try{c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d');if(!ctx)throw new Error('Canvas is unavailable.');ctx.drawImage(v,0,0);c.toBlob(blob=>{if(blob)downloadBlob(blob,`${file?.name.replace(/\.[^.]+$/,'')}-frame.png`);else setError('Could not create the image.');},'image/png');}catch(e){setError(e instanceof Error?e.message:'Frame extraction failed.');}};
 const runGif=async()=>{if(!file)return;cancelRef.current=false;setBusy(true);setProgress(3);setError('');try{const {FFmpeg}=await import('@ffmpeg/ffmpeg');const {toBlobURL}=await import('@ffmpeg/util');const ff=new FFmpeg();ffmpegRef.current=ff;ff.on('progress',({progress})=>setProgress(Math.max(5,Math.min(95,Math.round(progress*100)))));const base='https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';await ff.load({coreURL:await toBlobURL(`${base}/ffmpeg-core.js`,'text/javascript'),wasmURL:await toBlobURL(`${base}/ffmpeg-core.wasm`,'application/wasm')});await ff.writeFile('input',new Uint8Array(await file.arrayBuffer()));await ff.exec(['-ss',String(start),'-t',String(Math.min(8,(end||8)-start)),'-i','input','-vf','fps=12,scale=480:-1:flags=lanczos','-loop','0','output.gif']);const data=await ff.readFile('output.gif');const blob=new Blob([data as BlobPart],{type:'image/gif'});downloadBlob(blob,`${file.name.replace(/\.[^.]+$/,'')}.gif`);await ff.terminate();ffmpegRef.current=null;setProgress(100);}catch(e){setError(`GIF conversion failed: ${e instanceof Error?e.message:'Unsupported format or insufficient memory.'}`);}finally{if(ffmpegRef.current){try{await ffmpegRef.current.terminate();}catch{}ffmpegRef.current=null;}setBusy(false);}};
 const run=()=>{if(tool.category==='Audio')void processAudio();else if(tool.slug==='video-frame-extractor'||tool.slug==='video-thumbnail-extractor')extractFrame();else if(tool.slug==='video-to-gif')void runGif();else void captureVideo();};
 return <section className="workspace" aria-label={`${tool.title} workspace`}>
  <div className="workspace-top"><div><span className="eyebrow">PRIVATE BY DESIGN</span><h2>Start with your file</h2><p>Your media stays in this browser. Nothing is uploaded.</p></div><span className="privacy-pill"><ShieldCheck size={15}/> On-device processing</span></div>
  {!file?<label className="dropzone" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files?.[0];if(f)void inspect(f);}}><input type="file" multiple={tool.slug==='audio-merger'} accept={isAudio?'audio/*': 'video/*'} onChange={e=>{const list=Array.from(e.target.files||[]);if(list[0]){if(tool.slug==='audio-merger'){const total=list.reduce((n,f)=>n+f.size,0);if(list.length>10||total>MAX_FILE_BYTES){setError('Select up to 10 audio files with a combined size no greater than 250 MB.');return;}void inspect(list[0]);setMergeFiles(list);}else void inspect(list[0]);}}}/><span className="upload-icon"><UploadCloud size={28}/></span><strong>Drop your {tool.slug==='audio-merger'?'audio files':isAudio?'audio':'video'} here</strong><span>or <em>browse files</em> from your device</span><small>Maximum file size: 250 MB per file · {isAudio?'Audio':'Video'} files</small></label>:<div className="editor">
   <div className="file-row"><div className="file-icon">{isAudio?<FileAudio/>:<FileVideo/>}</div><div className="file-name"><strong>{file.name}{tool.slug==='audio-merger'&&mergeFiles.length>1?` + ${mergeFiles.length-1} more`:''}</strong><small>{(file.size/1024/1024).toFixed(2)} MB · {file.type||'Unknown format'}</small></div><button className="icon-button" onClick={reset} aria-label="Remove file"><RotateCcw size={17}/></button></div>
   {isAudio?<><audio ref={audioRef} src={url} controls className="media-player" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}/><div className="details-grid">{Object.entries(info).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>{!['audio-metadata-viewer','audio-duration-checker','audio-channel-information'].includes(tool.slug)&&<div className="controls-grid">{['audio-trimmer','audio-cutter'].includes(tool.slug)&&<><label>Start <input type="number" min="0" max={end||undefined} step="0.1" value={start} onChange={e=>setStart(Number(e.target.value))}/></label><label>End <input type="number" min={start} max={end||undefined} step="0.1" value={end} onChange={e=>setEnd(Number(e.target.value))}/></label></>}{tool.slug==='audio-speed-changer'&&<label>Speed <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value="0.5">0.5×</option><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>}{tool.slug==='audio-volume-changer'&&<label>Volume <select value={gain} onChange={e=>setGain(Number(e.target.value))}><option value="0.25">25%</option><option value="0.5">50%</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option></select></label>}{tool.slug==='audio-fade-in-out'&&<><label>Fade in (sec) <input type="number" min="0" max="30" step="0.1" value={fadeIn} onChange={e=>setFadeIn(Number(e.target.value))}/></label><label>Fade out (sec) <input type="number" min="0" max="30" step="0.1" value={fadeOut} onChange={e=>setFadeOut(Number(e.target.value))}/></label></>}</div>}</>:<><video ref={videoRef} src={url} controls className="media-player" onLoadedMetadata={e=>{const v=e.currentTarget;setEnd(v.duration);setInfo({Duration:formatTime(v.duration),Resolution:`${v.videoWidth} × ${v.videoHeight}`,'Aspect ratio':(v.videoWidth/v.videoHeight).toFixed(3)});}} onTimeUpdate={e=>setTime(e.currentTarget.currentTime)} onError={()=>setError('This video or its codec cannot be played by your browser.')}/><canvas ref={canvasRef} className="hidden"/><div className="details-grid">{Object.entries(info).map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}{time>0&&<div><small>Current position</small><strong>{formatTime(time)}</strong></div>}</div>{['video-trimmer'].includes(tool.slug)&&<div className="controls-grid"><label>Start (sec)<input type="number" min="0" max={end} step="0.1" value={start} onChange={e=>setStart(Number(e.target.value))}/></label><label>End (sec)<input type="number" min={start} max={end} step="0.1" value={end} onChange={e=>setEnd(Number(e.target.value))}/></label></div>}{tool.slug==='video-rotator'&&<label className="wide-label">Rotation <select value={rotation} onChange={e=>setRotation(Number(e.target.value))}><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label>}{tool.slug==='video-speed-changer'&&<label className="wide-label">Speed <select value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>}</>}
   <div className="action-row">{!['audio-metadata-viewer','audio-duration-checker','audio-channel-information','video-metadata-viewer','video-resolution-checker','video-frame-extractor','video-thumbnail-extractor'].includes(tool.slug)&&<button className="primary-button" onClick={run} disabled={busy}><Scissors size={17}/>{busy?'Processing…':tool.slug==='video-to-gif'?'Convert to GIF':'Process & download'}</button>}{['video-frame-extractor','video-thumbnail-extractor'].includes(tool.slug)&&<button className="primary-button" onClick={extractFrame}><Download size={17}/> Save current frame</button>}<button className="secondary-button" onClick={reset} disabled={busy}>Reset</button></div>
   {busy&&<div className="progress-wrap"><div className="progress-label"><span><Loader2 className="spin" size={14}/> Processing on your device</span><strong>{progress}%</strong></div><div className="progress-track"><i style={{width:`${progress}%`}}/></div><button className="cancel-button" onClick={()=>{cancelRef.current=true;activeCancelRef.current?.();if(ffmpegRef.current){void ffmpegRef.current.terminate();ffmpegRef.current=null;}setError('Cancellation requested.');}}>Cancel processing</button></div>}
  </div>}
  {error&&<div className="error-message" role="alert"><AlertCircle size={17}/>{error}</div>}
  <p className="limit-note"><ShieldCheck size={15}/>{tool.limitation}</p>
 </section>;
}
