export type StreamEvent={id:string;type:string;data:Record<string,unknown>};
export class StreamDecoder{
 private buffer="";
 push(chunk:string):StreamEvent[]{
  this.buffer+=chunk;
  if(this.buffer.length>1024*1024)throw new Error("Stream frame too large");
  const events:StreamEvent[]=[];
  const separator=/\r?\n\r?\n/;
  let boundary:RegExpExecArray|null;
  while((boundary=separator.exec(this.buffer))){
   const frame=this.buffer.slice(0,boundary.index);
   this.buffer=this.buffer.slice(boundary.index+boundary[0].length);
   let id="", type="message"; const lines:string[]=[];
   for(const line of frame.split(/\r?\n/)){
    const colon=line.indexOf(":"); if(colon<1)continue;
    const name=line.slice(0,colon);const value=line.slice(colon+1).replace(/^ /,"");
    if(name==="id")id=value;else if(name==="event")type=value;else if(name==="data")lines.push(value);
   }
   if(lines.length){try{const data=JSON.parse(lines.join("\n"));if(data&&typeof data==="object"&&!Array.isArray(data))events.push({id,type,data});}catch{/* malformed frames carry no state */}}
  }
  return events;
 }
}
export function newer(cursor:string,id:string){return /^\d{1,19}$/.test(id)&&BigInt(id)>BigInt(cursor||"0");}
