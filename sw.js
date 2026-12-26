/* Concentré : reçoit les notifications de fin sur téléphone. Rien d'autre : aucune page n'est mise en cache. */
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>{
  let m={};try{m=e.data.json();}catch(x){}
  e.waitUntil((async()=>{
    /* page déjà sous les yeux : elle sonne elle-même (Apple exige pourtant toujours une notification) */
    const apple=/iPhone|iPad|Mac OS/.test(navigator.userAgent),L=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    if(!apple&&L.some(c=>c.focused&&c.visibilityState==="visible"))return;
    await self.registration.showNotification(String(m.titre||"Concentré"),{body:String(m.texte||""),tag:"concentre",renotify:true,icon:"icones/icone-192.png",vibrate:[180,80,180]});
  })());
});
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  e.waitUntil((async()=>{const L=await self.clients.matchAll({type:"window",includeUncontrolled:true});if(L[0])return L[0].focus();return self.clients.openWindow("./#focus");})());
});
