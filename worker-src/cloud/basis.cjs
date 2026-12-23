function adjusted(bars){const use=bars.length>0&&bars.every(b=>Number.isFinite(b.ac)&&b.ac>0);return{basis:use?'Complete provider adjusted-close returns':'Provider-close returns: adjusted series incomplete or unavailable',bars:bars.map(b=>{const ratio=use?b.ac/b.c:1;return{...b,rawClose:b.rawClose??b.c,o:b.o*ratio,h:b.h*ratio,l:b.l*ratio,c:use?b.ac:b.c}})}}
module.exports={adjusted};
