const STORE='runs',NAME='equora-signal-evidence';
function database(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(NAME+':'+window.samatvaScope,1);
  request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'id'});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
async function withStore(mode,run){
 const db=await database();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,mode),request=run(tx.objectStore(STORE));
  tx.oncomplete=()=>resolve(request.result);
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('Evidence could not be saved.'));
 })}finally{db.close()}
}
export const listEvidence=()=>withStore('readonly',s=>s.getAll());
export const saveEvidence=row=>withStore('readwrite',s=>s.put(row));
export const deleteEvidence=id=>withStore('readwrite',s=>s.delete(id));
