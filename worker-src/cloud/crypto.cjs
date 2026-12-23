module.exports={randomUUID:()=>crypto.randomUUID(),randomBytes:n=>({toString:()=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('')})};
