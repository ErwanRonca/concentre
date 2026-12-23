/* Tirage : un cocon de feuilles s'ouvre et l'objet en sort.
   Tout est dessine dans UN canvas a partir d'images preparees. Rien ne tourne une fois la scene posee.
   tirageAnim(canvas,{ti:"com"|"rare"|"epi"|"rien",objet:"vasque",base:"images/",fixe:false,surTexte:fn}) -> Promise de {fin(),va(t)} */
/* hauteur et duree du bond : plus l'objet est rare, plus il saute haut */
const TI_BOND={com:[.11,.42],rare:[.15,.52],epi:[.17,.6]};
const TI_COUPE=[.008,.05,.992,.925]; /* partie visible du carre de rendu : gauche, haut, droite, bas */
const TI_PIED=.6;                    /* hauteur du sol, au centre */
const TI_K=2.35/2.55,TI_PO=.6085;    /* les objets ont ete rendus d'un peu plus pres que le cocon */
function tiImage(u){return new Promise((ok,non)=>{const i=new Image();i.onload=()=>(i.decode?i.decode():Promise.resolve()).then(()=>ok(i),()=>ok(i));i.onerror=non;i.src=u;});}
async function tirageAnim(cv,{ti="rare",objet,base="images/",fixe=false,surTexte=()=>{},surFin=()=>{},auto=true,debut=0,retard=0}={}){
  const js=u=>fetch(base+u).then(r=>{if(!r.ok)throw Error(u);return r.json();});
  const[A,pl,fond,O,io,om]=await Promise.all([js(`cocon-${ti}.json`),tiImage(base+`cocon-${ti}.webp`),tiImage(base+"fond.webp"),...(objet?[js(objet+".json"),tiImage(base+objet+".webp"),tiImage(base+objet+"-ombre.webp")]:[])]);
  const T0=A.T0,TI_FIN=A.fin,[bh,bl]=TI_BOND[ti]||[0,0],TI_SAUT=T0+A.saut,TI_POSE=TI_SAUT+bl,TI_TEXTE=objet?TI_POSE+.12:T0+.75;
  const[g,h,d,b]=TI_COUPE,larg=cv.clientWidth||316,k=Math.min(2.5,Math.max(1,devicePixelRatio||1)),C=larg*k/(d-g);/* cote du carre, en points du canvas */
  cv.width=Math.round(C*(d-g));cv.height=Math.round(C*(b-h));const x=cv.getContext("2d");x.imageSmoothingQuality="high";
  let e=1;const piece=p=>{if(p)x.drawImage(pl,p[0],p[1],p[2],p[3],p[4]*e,p[5]*e,p[2]*e,p[3]*e);};
  /* O.e : plus grande echelle ou l'objet tient dans le rond de terre sans toucher une feuille ; ep : taille cachee dans le cocon */
  const ech=objet?Math.min(1.35,O.e,1.1/O.H):1,ep=objet?Math.min(.15/O.R,.34/O.H,ech):1;
  const borne=u=>Math.max(0,Math.min(1,u)),rebond=(u,c)=>{u=borne(u)-1;return 1+(c+1)*u*u*u+c*u*u;};
  function dessine(t){let n=0;while(n<A.t.length-1&&A.t[n+1]<=t+1e-3)n++;const[ar,av]=A.i[n];e=C/(n==A.t.length-1?A.cf:A.c);
    x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,cv.width,cv.height);x.setTransform(1,0,0,1,-g*C,-h*C);
    x.drawImage(fond,0,0,C,C);piece(ar);
    /* avant le bond, l'objet est tout petit au coeur du cocon, derriere les feuilles de devant ;
       ensuite toutes les feuilles sont couchees autour du rond de terre et l'objet grandit au milieu */
    if(objet&&t>=T0){const u=borne((t-TI_SAUT)/bl),s=t-TI_POSE;
      const y=u<1?bh*4*u*(1-u):s<.2?.014*4*(s/.2)*(1-s/.2):0,z=(ep+(ech-ep)*(u>0?rebond(u/.62,1.1):0))*TI_K,r=u<1?-.09*Math.sin(u*Math.PI)*(1-.3*u):.045*Math.exp(-5.2*s)*Math.sin(15*s);
      const pose=(im,q)=>x.drawImage(im,(q[0]-.5-O.c[0])*C,(q[1]-TI_PO-O.c[1])*C,q[2]*C,q[3]*C);
      x.save();x.beginPath();x.moveTo(.012*C,TI_PIED*C);x.lineTo(.5*C,(TI_PIED-.2567)*C);x.lineTo(.988*C,TI_PIED*C);x.lineTo(.5*C,(TI_PIED+.2567)*C);x.clip();/* l'ombre reste sur l'herbe */
      x.translate(.5*C,TI_PIED*C);x.scale(z*(1+y*.8),z*(1+y*.8));x.globalAlpha=.85*borne((t-T0)/.2)*Math.max(.25,1-y*3.6);pose(om,O.o);x.restore();
      x.save();x.translate(.5*C,(TI_PIED-y)*C);x.rotate(r);x.scale(z,z);pose(io,O.s);x.restore();}
    piece(av);}
  let dit=false,arret=false;const texte=()=>{if(!dit){dit=true;surTexte();}};
  const fin=()=>{if(arret)return;arret=true;dessine(TI_FIN+1);texte();surFin();};
  if(fixe){fin();}
  else if(auto){let d0=null;const pas=m=>{if(arret||!cv.isConnected)return;d0??=m;const t=debut+Math.max(0,(m-d0)/1000-retard);if(t>=TI_TEXTE)texte();if(t>=TI_FIN)return fin();dessine(t);requestAnimationFrame(pas);};dessine(debut);requestAnimationFrame(pas);}
  return{fin,va(t){dessine(t);return t>=TI_TEXTE;},duree:TI_FIN,texte:TI_TEXTE,saut:TI_SAUT,bond:bl};
}
