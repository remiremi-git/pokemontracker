import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Bug, Moon, Crown, Zap, Sparkles, Swords, Flame, Feather, Ghost, Leaf,
  Mountain, Snowflake, CircleDot, FlaskConical, Orbit, Gem, Shield, Waves, ImagePlus } from "lucide-react";
import { ConsoleDialog, DialogHeading } from "./modals/ConsoleDialog";

const symbols = {
  bug:[Bug,"#c5dc71"], dark:[Moon,"#bda8e7"], dragon:[Crown,"#a59fff"],
  electric:[Zap,"#ffdc60"], fairy:[Sparkles,"#f6ade1"], fighting:[Swords,"#ff9680"],
  fire:[Flame,"#ffa15e"], flying:[Feather,"#a2c7ff"], ghost:[Ghost,"#be95ff"],
  grass:[Leaf,"#90df96"], ground:[Mountain,"#e5bd83"], ice:[Snowflake,"#84edf2"],
  normal:[CircleDot,"#c3cedb"], poison:[FlaskConical,"#df9bee"], psychic:[Orbit,"#ff93bf"],
  rock:[Gem,"#dbba80"], steel:[Shield,"#b5cfdb"], water:[Waves,"#79b5ff"],
} as const;
function symbol(type?:string) {
  const key = type?.trim().toLowerCase() ?? "";
  return Object.prototype.hasOwnProperty.call(symbols,key) ? symbols[key as keyof typeof symbols] : symbols.normal;
}

export function TypeGlyph({type}:{type?:string}) {
  const [Icon,color]=symbol(type);
  return <span className="type-glyph" style={{color}} aria-hidden><Icon size={16}/></span>;
}

// Separate from campaign storage. Cache keys are local identifiers, never fetched.
const cacheName = "tracker-species-art-v1";
const event = "tracker-icon-change";
function artKey(name:string) {
  return "/species-art?name="+encodeURIComponent(name.trim().normalize("NFC").toLowerCase());
}
async function thumbnail(file:File) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>5*1024*1024)
    throw new Error("Choose a PNG, JPEG or WebP up to 5 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=128;
    const ratio=128/Math.max(image.width,image.height);
    const w=image.width*ratio,h=image.height*ratio;
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("Image conversion unavailable.");
    ctx.imageSmoothingEnabled=ratio<1;
    ctx.drawImage(image,(128-w)/2,(128-h)/2,w,h);
    return canvas.toDataURL("image/png");
  } finally {image.close();}
}

export function SpeciesIcon({name,types=[],editable=false}:{name:string;types?:string[];editable?:boolean}) {
  const key=artKey(name);
  const [art,setArt]=useState<{key:string;src:string}>();
  const [open,setOpen]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const src=art?.key===key ? art.src : undefined;
  useEffect(()=>{
    let revision=0;
    async function read() {
      const current=++revision;
      try {
        const result=await caches.match(key,{cacheName});
        const data=await result?.text();
        if(current===revision) setArt(data?.startsWith("data:image/png;base64,") ? {key,src:data} : undefined);
      } catch { /* Type glyphs also work without browser storage. */ }
    }
    function refresh(e:Event) {if((e as CustomEvent).detail===key) void read();}
    window.addEventListener(event,refresh);
    void read();
    return ()=>{revision++;window.removeEventListener(event,refresh);};
  },[key]);
  async function save(file?:File) {
    setBusy(true);setError("");
    try {
      const cache=await caches.open(cacheName);
      if(file) await cache.put(key,new Response(await thumbnail(file)));
      else await cache.delete(key);
      window.dispatchEvent(new CustomEvent(event,{detail:key}));
      setOpen(false);
    } catch(e) {
      setError("Could not save the icon. "+(e instanceof Error ? e.message : "Check browser storage."));
    } finally {setBusy(false);}
  }
  const [Icon,color]=symbol(types?.[0]);
  const icon=<span className="species-icon" aria-hidden style={{"--tint":color,"--accent-type":symbol(types?.[1] ?? types?.[0])[1]} as CSSProperties}>
    {src ? <img src={src} alt="" onError={()=>setArt(undefined)}/> : <Icon/>}
  </span>;
  if(!editable) return icon;
  const close=()=>{if(!busy)setOpen(false);};
  return <>
    <button className="species-edit" aria-label={"Change icon for "+name} title="Change species icon" onClick={()=>{setError("");setOpen(true);}}>{icon}<ImagePlus size={14}/></button>
    {open && <ConsoleDialog kind="participant" title="Species icon" onClose={close}>
      <DialogHeading>{name} icon</DialogHeading>
      <p>Choose artwork you own for all {name} entries in this browser on this site. Icons stay out of campaign exports.</p>
      <p className="reference-source">PNG, JPEG or WebP up to 5 MB.</p>
      {error && <p role="alert">{error}</p>}
      <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
        const file=e.target.files?.[0];e.target.value="";if(file)void save(file);
      }}/>
      <div className="dialog-actions">
        <button autoFocus disabled={busy} onClick={close}>Cancel</button>
        {src && <button disabled={busy} onClick={()=>save()}>Use type icon</button>}
        <button disabled={busy} className="primary" onClick={()=>input.current?.click()}>{busy?"Saving…":"Choose image"}</button>
      </div>
    </ConsoleDialog>}
  </>;
}
