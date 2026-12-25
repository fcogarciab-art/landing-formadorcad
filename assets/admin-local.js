(()=>{'use strict';
const prod=location.origin==='https://landing-formadorcad.pages.dev';
const stage=location.origin==='https://formadorcad-pruebas.landing-formadorcad.pages.dev';
const local=stage||location.protocol==='file:'||['localhost','127.0.0.1'].includes(location.hostname);
window.FCADAdmin={prod,stage,local,setup({kind,read,serialize,validate,status,container}){
 if(prod)return;
 const box=document.createElement('div');box.style.cssText='padding:14px;margin:12px 0;border:1px solid #879d36;background:#191C1A;color:#fff';
 const msg=document.createElement('p');msg.textContent=stage?'ENTORNO DE PRUEBAS · No se puede publicar.':local?'MODO LOCAL · Guarda y previsualiza tu borrador sin publicar.':'MODO DE PRUEBA · La publicación está bloqueada.';box.append(msg);
 container.prepend(box);
 if(!local)return;
 let child=null;
 const expected=location.protocol==='file:'?'null':location.origin;
 const allowed=['recursos','servicios','ftools'];
 window.addEventListener('message',e=>{
   if(e.source!==child||e.origin!==expected||e.data?.type!=='fcad-preview-ready'||e.data.kind!==kind||!allowed.includes(kind))return;
   e.source.postMessage({type:'fcad-preview-data',kind,catalog:read()},expected==='null'?'*':expected);
 });
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className='primary';b.onclick=fn;box.append(b);return b};
 button('PREVISUALIZAR BORRADOR',()=>{if(!validate())return status('Revisa los campos obligatorios antes de previsualizar.');child=window.open('VISTA_PREVIA_LOCAL.html?borrador='+encodeURIComponent(kind)+'#'+kind,'_blank');if(!child)status('Permite ventanas emergentes para abrir la vista previa.');});
 if(!stage&&typeof window.showDirectoryPicker==='function')button('GUARDAR EN CARPETA LOCAL',async()=>{if(!validate())return status('Revisa los campos obligatorios antes de guardar.');try{
   const dir=await window.showDirectoryPicker({mode:'readwrite'});await dir.getFileHandle('VISTA_PREVIA_LOCAL.html');await dir.getFileHandle('gestor-'+kind+'.html');
   const sub=await dir.getDirectoryHandle(kind);const f=await sub.getFileHandle(kind==='recursos'?'recursos.js':'catalogo.js');const stream=await f.createWritable();await stream.write(serialize());await stream.close();status('Catálogo guardado en la carpeta local. Recarga la vista previa para comprobarlo.');
 }catch(e){if(e.name!=='AbortError')status('No se pudo guardar. Selecciona la carpeta web extraída o utiliza DESCARGAR CATÁLOGO.');}});
}};})();