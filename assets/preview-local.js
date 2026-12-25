(()=>{'use strict';
const local=location.origin==='https://formadorcad-pruebas.landing-formadorcad.pages.dev'||location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname);
const kind=new URLSearchParams(location.search).get('borrador');
const vars={recursos:'FORMADORCAD_RECURSOS',servicios:'FORMADORCAD_SERVICIOS',ftools:'FORMADORCAD_FTOOLS'};
const expected=location.protocol==='file:'?'null':location.origin;
window.FCADPreview={
 kind:local&&Object.hasOwn(vars,kind)?kind:null,
 link(href){if(!this.kind)return href;const u=new URL(href,location.href);u.searchParams.set('borrador',this.kind);return u.href;},
 home(section){return this.link('VISTA_PREVIA_LOCAL.html#'+section);}
};
window.FCADPreview.ready=new Promise(resolve=>{
 if(!window.FCADPreview.kind){resolve(false);return;}
 const banner=document.createElement('div');banner.style.cssText='position:relative;background:#C8FF00;color:#070807;padding:10px;text-align:center;font:700 14px Segoe UI, sans-serif';banner.textContent='VISTA PREVIA LOCAL · esperando borrador';document.body.prepend(banner);
 if(!window.opener){banner.textContent='VISTA PREVIA LOCAL · catálogo de archivos';resolve(false);return;}
 let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);window.removeEventListener('message',handler);banner.textContent=ok?'VISTA PREVIA LOCAL · borrador de '+kind+' · no publicado':'VISTA PREVIA LOCAL · no se recibió el borrador; se muestran archivos locales';resolve(ok)};
 const handler=e=>{if(e.source!==window.opener||e.origin!==expected||e.data?.type!=='fcad-preview-data'||e.data.kind!==kind||!Array.isArray(e.data.catalog))return;window[vars[kind]]=e.data.catalog;finish(true)};
 window.addEventListener('message',handler);const timer=setTimeout(()=>finish(false),2500);
 window.opener.postMessage({type:'fcad-preview-ready',kind},expected==='null'?'*':expected);
});
})();