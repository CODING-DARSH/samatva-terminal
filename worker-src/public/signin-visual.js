import {paintWave} from '../../hosted-assets/wave-canvas.js'

const main=document.getElementById('button')?.closest('main')
if(main){
 const css=document.createElement('style')
 css.textContent=`
 html,body{background:#070d10;color:#f0f5f4}
 body{margin:0;min-height:100vh;min-height:100svh;display:grid;place-items:center;padding:24px 16px;box-sizing:border-box;font:16px/1.55 Arial,sans-serif;isolation:isolate}
 body main{background:rgba(12,21,25,.96);box-sizing:border-box;max-width:100%;width:min(438px,100%);border:1px solid #2b4143;border-radius:22px;text-align:left;padding:clamp(20px,5vw,40px);box-shadow:0 18px 80px #0006}
 main img{display:block;margin:0 0 16px;border-radius:12px;width:48px;height:48px}
 main small{color:#55e1b3;font:11px monospace;letter-spacing:.12em}
 main h1{font:600 clamp(30px,5vw,38px)/1.1 Arial,sans-serif;letter-spacing:-.055em;margin:14px 0;color:#f0f5f4}
 main h1 em{font:italic 1.06em Georgia,serif;color:#e7c17e}
 main p{color:#acbdc0;font:15px/1.6 Arial,sans-serif}
 main #button{max-width:100%;margin:24px 0 14px}
 main p[role=status]{font-size:13px}
 main [data-install]{margin-inline:0}main [data-install],main a{color:#55e1b3;background:none;border:none;font-weight:600;padding:8px 0}
 .signin-wave{position:fixed;inset:14% 0 auto;width:100%;height:78%;pointer-events:none;z-index:-1}
 .signin-pause{position:fixed;right:16px;bottom:16px;width:38px;height:38px;background:#0c1519;color:#a3b1b7;border:1px solid #314747;border-radius:50%;cursor:pointer}
 @media(max-width:700px){body{padding-top:min(23vh,180px)}.signin-wave{top:1%;height:34%}}
 @media(prefers-reduced-motion:no-preference){body main{animation:enter .45s ease-out}@keyframes enter{from{opacity:.3;transform:translateY(10px)}}}
 `
 document.head.append(css)
 main.querySelector('h1').innerHTML='Sign in to <em>continue</em>'
 const canvas=document.createElement('canvas'),pause=document.createElement('button')
 canvas.className='signin-wave';canvas.setAttribute('aria-hidden','true')
 pause.className='signin-pause';pause.type='button'
 document.body.append(canvas,pause)
 paintWave(canvas,pause)
}
