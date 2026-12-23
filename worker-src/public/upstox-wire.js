const decoder=new TextDecoder();
const encoder=new TextEncoder();

export function subscribeToTrades(instrument){
 return encoder.encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:instrument.startsWith('NSE_EQ|')?'full':'ltpc',instrumentKeys:[instrument]}}));
}

// Upstox MarketDataFeedV3.proto. Only FeedResponse.feeds and LTPC are needed in ltpc mode.
function fields(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),result=[];
 let position=0;
 function varint(){
  let value=0,factor=1;
  for(let index=0;index<10&&position<bytes.length;index++){
   const byte=bytes[position++];
   value+=(byte&127)*factor;
   if(!(byte&128))return value;
   factor*=128;
  }
  throw Error('Invalid market-data message.');
 }
 while(position<bytes.length){
  const tag=varint(),id=Math.floor(tag/8),kind=tag%8;
  if(!id)throw Error('Invalid market-data field.');
  if(kind===0){result.push([id,varint()]);continue}
  if(kind===1){
   if(position+8>bytes.length)throw Error('Truncated market-data message.');
   result.push([id,view.getFloat64(position,true)]);position+=8;continue;
  }
  const size=kind===2?varint():kind===5?4:NaN;
  if(!Number.isSafeInteger(size)||size<0||position+size>bytes.length)throw Error('Invalid market-data length.');
  if(kind===2)result.push([id,bytes.subarray(position,position+size)]);
  position+=size;
 }
 return result;
}

export function decodeTick(buffer,key){
 const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);
 if(bytes.length>65536)return null;
 const response=fields(bytes),type=response.find(([field])=>field===1)?.[1]??0;
 if(type!==0&&type!==1)return null;
 for(const [id,message] of response){
  if(id!==2||!(message instanceof Uint8Array))continue;
  const entry=new Map(fields(message)),instrument=entry.get(1),value=entry.get(2);
  if(!(instrument instanceof Uint8Array)||decoder.decode(instrument)!==key||!(value instanceof Uint8Array))continue;
  const feed=new Map(fields(value));
  const full=feed.get(2);
  const market=full instanceof Uint8Array?new Map(fields(full)).get(1):null;
  const marketFields=market instanceof Uint8Array?new Map(fields(market)):null;
  const priceMessage=feed.get(1)||marketFields?.get(1);
  if(!(priceMessage instanceof Uint8Array))continue;
  const tick=new Map(fields(priceMessage)),price=tick.get(1),time=tick.get(2);
  if(Number.isFinite(price)&&price>0&&Number.isSafeInteger(time)&&time>0){
   const dayVolume=marketFields?.get(6),packetTime=response.find(([field])=>field===3)?.[1];
   return {price,time,snapshot:type===0,...(Number.isSafeInteger(dayVolume)&&dayVolume>=0?{dayVolume}:{}),...(Number.isSafeInteger(packetTime)&&packetTime>0?{packetTime}:{})};
  }
 }
 return null;
}
