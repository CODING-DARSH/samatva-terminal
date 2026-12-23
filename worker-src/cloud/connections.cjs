module.exports={createConnections:()=>({preferred:()=>[],preferences:()=>({quoteProvider:'public',historyProvider:'public'}),status:()=>({enabled:false}),redact:e=>String(e?.message||e)})};
