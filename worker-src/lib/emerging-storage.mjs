// Read existing reports first. No cross-request promises, user data or completion flags.
export const schema=[
 'CREATE TABLE IF NOT EXISTS emerging_daily (exchange TEXT,day TEXT,payload TEXT,PRIMARY KEY(exchange,day))',
 'CREATE TABLE IF NOT EXISTS emerging_reviews (model TEXT,exchange TEXT,day TEXT,payload TEXT,PRIMARY KEY(model,exchange,day))'
];
export async function withEmergingTables(db,read){
 try{return await read()}
 catch(err){
  if(!/no such table:\s*(?:main\.)?emerging_(?:reviews|daily)\b/i.test(String(err?.message)))throw err;
  for(const sql of schema)await db.prepare(sql).run();
  return read();
 }
}
